"""Score a frozen MatchLens pre-match board against verified final scores.

Usage: python scripts/audit_prematch_results.py scan-output/prematch-ranking-audit.json results.csv
results.csv columns: event_id,home_score,away_score,status
status must be FINAL; volleyball scores are sets won.
Never count unverified/missing scores as losses.
"""
import csv
import json
import sys
from pathlib import Path

def evaluate(row, home, away):
    family = row.get('family')
    side = str(row.get('side') or '').lower()
    try:
        line = float(row['line'])
    except (TypeError, ValueError):
        return 'UNSUPPORTED'
    if abs(line * 2 - round(line * 2)) > 1e-8 or round(line * 2) % 2 == 0:
        return 'EXCLUDED_ASIAN'
    if family == 'match_goals':
        actual = home + away
    elif family == 'team_goals':
        match = str(row.get('match') or '')
        names = match.split(' - ', 1)
        team = str(row.get('team') or '').strip().casefold()
        if len(names) != 2:
            return 'TEAM_UNRESOLVED'
        if team == names[0].strip().casefold():
            actual = home
        elif team == names[1].strip().casefold():
            actual = away
        else:
            return 'TEAM_UNRESOLVED'
    elif family == 'set_handicap':
        match = str(row.get('match') or '')
        names = match.split(' - ', 1)
        team = str(row.get('team') or '').strip().casefold()
        if len(names) != 2:
            return 'TEAM_UNRESOLVED'
        if team == names[0].strip().casefold():
            actual = home - away
        elif team == names[1].strip().casefold():
            actual = away - home
        else:
            return 'TEAM_UNRESOLVED'
        return 'WON' if actual + line > 0 else 'LOST'
    else:
        return 'UNSUPPORTED'  # cards need separate verified card counts
    if side == 'over':
        return 'WON' if actual > line else 'LOST'
    if side == 'under':
        return 'WON' if actual < line else 'LOST'
    return 'UNSUPPORTED'

def summary(rows):
    valid = [r for r in rows if r['result'] in ('WON', 'LOST')]
    top = [r for r in valid if r.get('top5')]
    def stats(group):
        wins = sum(r['result'] == 'WON' for r in group)
        return {'won': wins, 'lost': len(group)-wins,
                'hit_rate': round(wins/len(group), 4) if group else None}
    return {'top5':stats(top),'all':stats(valid),
            'verified_total':len(valid),'pending_or_unsupported':len(rows)-len(valid),
            'warning':'Retrospective hit rate is not a calibrated win probability or ROI.'}

def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    source = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    with open(sys.argv[2],encoding='utf-8-sig',newline='') as f:
        finals={str(r['event_id']):r for r in csv.DictReader(f)
                if str(r.get('status','')).upper()=='FINAL'}
    rows=source['rows']
    for row in rows:
        final=finals.get(str(row.get('event_id')))
        if not final:
            row['result']='PENDING'
            continue
        try:
            h=int(final['home_score']); a=int(final['away_score'])
            if h<0 or a<0: raise ValueError('negative score')
        except (ValueError,KeyError):
            row['result']='INVALID_FINAL'
            continue
        row['result']=evaluate(row,h,a)
        row['actual_score']=f'{h}-{a}'
    out={'summary':summary(rows),'rows':rows}
    destination=Path(sys.argv[1]).with_name('postmatch-ranking-audit.json')
    destination.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(out['summary'],ensure_ascii=False,indent=2))

if __name__=='__main__':
    main()
