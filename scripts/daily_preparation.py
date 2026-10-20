"""Read-only daily collection report. No ticket selection or database writes."""
import json
import re
import unicodedata
from datetime import datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

TZ = ZoneInfo('Europe/Brussels')
# Explicit aliases checked against the 15 October provider inventory.
ALIASES = {
    'fcsalzburg': 'salzburg', 'milan': 'acmilan', 'leverkusen': 'bayerleverkusen',
    'royaleunionsaintgilloise': 'royaleunionsg', 'olympiacos': 'olympiacospiraeus',
    'celta': 'celtavigo', 'viktoriaplzen': 'plzen', 'nec': 'nijmegen',
    'staderennais': 'rennes', 'jagielloniabialystok': 'jagiellonia',
    'ksegnatiarrogozhine': 'egnatia', 'redstarbelgrade': 'crvenazvezda',
    'agfaarhus': 'aarhus', 'csuniversitateacraiova': 'univcraiova',
    'fckairatalmaty': 'kairatalmaty', 'mjallbyaif': 'mjallby', 'interclubdescaldes': 'interescaldes',
    'paphosfc': 'pafos', 'scfreiburg': 'freiburg', 'fkjablonec': 'jablonec',
    'fkkaunozalgiris': 'kaunozalgiris', 'fctwente': 'twente', 'fcthun': 'thun',
    'lincolnredimpsfc': 'lincolnredimps', 'sinttruidense': 'sttruiden',
    'fcnordsjaelland': 'nordsjaelland', 'vdkgentw': 'gentw',
    'rasenballsportleipzig': 'leipzig', 'rbleipzig': 'leipzig',
}


def parse_time(value):
    try:
        parsed = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        return parsed.astimezone(TZ) if parsed.tzinfo else None
    except (ValueError, TypeError):
        return None

def day_window(target_date, now):
    if target_date:
        raw = str(target_date).strip()
        day = None
        for fmt in ('%Y-%m-%d', '%d-%m-%Y', '%d/%m/%Y'):
            try:
                day = datetime.strptime(raw, fmt).date()
                break
            except ValueError:
                continue
        if day is None:
            raise ValueError(f'Invalid TARGET_DATE {raw!r}; use YYYY-MM-DD or DD-MM-YYYY')
    else:
        day = now.astimezone(TZ).date()
    start = datetime.combine(day, time.min, TZ)
    return start, start + timedelta(days=1)

def key(value):
    text = str(value or '').lower().replace('æ', 'ae').replace('ø', 'o').replace('œ', 'oe').replace('ß', 'ss')
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode()
    normalized = re.sub(r'[^a-z0-9]', '', text)
    return ALIASES.get(normalized, normalized)

def history_for(history, team, other, sport, cutoff):
    from volleyball_history import team_key, valid_sets
    normalize = key if sport == 'football' else team_key
    result = []
    seen = set()
    for event in history:
        when = parse_time(event.get('time'))
        event_sport = str(event.get('sport', ''))
        if not when or when >= cutoff or not event_sport.startswith('soccer_' if sport == 'football' else 'volleyball'):
            continue
        if sport == 'volleyball' and not (event.get('score_verified') is True and event.get('score_unit') == 'sets' and valid_sets(event.get('hs'), event.get('as'))):
            continue
        home, away = normalize(event.get('home')), normalize(event.get('away'))
        if normalize(team) not in (home, away):
            continue
        if other and {home, away} != {normalize(team), normalize(other)}:
            continue
        if not all(isinstance(event.get(k), (int, float)) and not isinstance(event.get(k), bool) and event[k] >= 0 for k in ('hs', 'as')):
            continue
        identity = (event_sport, when.isoformat(), home, away)
        if identity in seen:
            continue
        seen.add(identity)
        result.append({**event, 'date': when.isoformat(), 'source': event.get('source', 'PropLine completed scores'),
                       'score_unit': 'goals' if sport == 'football' else ('sets' if event.get('score_verified') is True and event.get('score_unit') == 'sets' else 'unverified')})
    return sorted(result, key=lambda e: e['date'], reverse=True)[:10]

def openligadb_history(path='data/v2/matches.json'):
    """Normalize previously collected free OpenLigaDB final scores for daily history."""
    try:
        records=json.loads(Path(path).read_text(encoding='utf-8'))
    except (OSError,ValueError):
        return []
    output=[]
    for row in records if isinstance(records,list) else []:
        if not row.get('finished'):continue
        hg,ag=row.get('home_goals'),row.get('away_goals')
        if not all(isinstance(v,int) and not isinstance(v,bool) and v>=0 for v in (hg,ag)):
            continue
        if not row.get('home') or not row.get('away') or not parse_time(row.get('date')):
            continue
        output.append({'sport':'soccer_openligadb','home':row['home'],
                       'away':row['away'],'hs':hg,'as':ag,
                       'time':row['date'],'source':'OpenLigaDB',
                       'competition':row.get('competition'),
                       'score_unit':'goals'})
    return output

def _valid_date(value, fmt):
    try:
        datetime.strptime(value, fmt)
        return True
    except ValueError:
        return False

def football_data_history(rows):
    history = []
    for row in rows:
        try:
            raw_date = str(row.get('Date', '')).strip()
            date = next((datetime.strptime(raw_date, fmt).replace(tzinfo=TZ) for fmt in ('%d/%m/%Y', '%d/%m/%y', '%Y-%m-%d') if _valid_date(raw_date, fmt)), None)
            if date is None: continue
            home_score, away_score = int(row['FTHG']), int(row['FTAG'])
            if home_score < 0 or away_score < 0: continue
        except (ValueError, TypeError, KeyError):
            continue
        event = {'sport': 'soccer_football_data', 'home': row['HomeTeam'], 'away': row['AwayTeam'],
                 'hs': home_score, 'as': away_score, 'time': date.isoformat(),
                 'source': 'Football-Data.co.uk CSV', 'competition': row.get('_competition'),
                 'coverage': 'Domestic leagues in downloaded CSVs; not all competitions.'}
        for field, column in [('home_yellow', 'HY'), ('away_yellow', 'AY'), ('home_red', 'HR'), ('away_red', 'AR')]:
            try: event[field] = int(row[column]) if row.get(column) not in ('', None) else None
            except (ValueError, TypeError): event[field] = None
        history.append(event)
    return history


def build_preparation(inventory, football, volleyball, history, target_date, now, errors, reference=None):
    start, end = day_window(target_date, now)
    priced = {(sport, str(e['event_id'])): e for sport, events in [('football', football), ('volleyball', volleyball)] for e in events}
    unique = {}
    for fixture in inventory:
        when = parse_time(fixture.get('commence_time'))
        if not when or not start <= when < end:
            continue
        unique[(fixture['sport'], str(fixture['event_id']))] = fixture
    fixtures = []
    for identity, fixture in unique.items():
        event = priced.get(identity, {})
        sport = fixture['sport']
        home = history_for(history, fixture['home'], None, sport, min(now, start))
        away = history_for(history, fixture['away'], None, sport, min(now, start))
        h2h = history_for(history, fixture['home'], fixture['away'], sport, min(now, start))
        rows = event.get('rows', [])
        fixtures.append({**fixture, 'odds_rows': rows, 'market_families': sorted({r.get('family') for r in rows if r.get('family')}),
                         'last10_home': home, 'last10_away': away, 'last10_h2h': h2h,
                         'coverage': {'odds': 'AVAILABLE' if rows else 'MISSING', 'home_history': f'{len(home)}/10',
                                      'away_history': f'{len(away)}/10', 'h2h': f'{len(h2h)}/10',
                                      'cards_history': {'home': sum(e.get('home_yellow') is not None and e.get('away_yellow') is not None for e in home),
                                                        'away': sum(e.get('home_yellow') is not None and e.get('away_yellow') is not None for e in away)}, 'referee': 'NOT_COLLECTED',
                                      'lineups_absences': 'MANUAL_REVIEW', 'volley_score_units': 'UNVERIFIED' if sport == 'volleyball' else 'NOT_APPLICABLE'},
                         'analysis_status': 'INCOMPLETE_ANALYSIS', 'betano_odds': None,
                         'eligibility': 'ALREADY_STARTED' if parse_time(fixture['commence_time']) <= now else 'PREMATCH'})
    from volleyball_history import handicap_profile
    for fixture in fixtures:
        if fixture['sport'] != 'volleyball': continue
        fixture['volley_handicap_profiles'] = {
            'home_form': handicap_profile(fixture['last10_home'], fixture['home']),
            'away_form': handicap_profile(fixture['last10_away'], fixture['away']),
            'home_h2h': handicap_profile(fixture['last10_h2h'], fixture['home']),
            'away_h2h': handicap_profile(fixture['last10_h2h'], fixture['away'])}
        histories = fixture['last10_home'] + fixture['last10_away'] + fixture['last10_h2h']
        fixture['coverage']['volley_score_units'] = 'VERIFIED_SETS' if histories and all(e.get('score_unit') == 'sets' for e in histories) else 'INCOMPLETE_VERIFIED_SETS'
    fixtures.sort(key=lambda e: (e['commence_time'], e['sport'], e['home']))
    reference = reference if reference and reference.get('date') == start.date().isoformat() else None
    known = {(e['sport'], key(e['home']), key(e['away'])) for e in fixtures}
    unmatched = [e for e in (reference or {}).get('fixtures', []) if (e['sport'], key(e['home']), key(e['away'])) not in known]
    return {'date': start.date().isoformat(), 'timezone': str(TZ), 'generated_at': now.isoformat(),
            'purpose': 'Preparation for analysis in chat; MatchLens only publishes and documents final decisions.',
            'status': 'INCOMPLETE_ANALYSIS', 'worldwide_coverage_verified': False,
            'counts': {sport: sum(e['sport'] == sport for e in fixtures) for sport in ('football', 'volleyball')},
            'fixtures': fixtures, 'reference': reference, 'unmatched_reference_fixtures': unmatched,
            'errors': errors, 'ticket': None,
            'limitations': ['Provider discovery is not a complete worldwide calendar.',
                           'History from returned PropLine scores and downloaded Football-Data league CSVs; not all competitions and no fabricated samples.',
                           'H2H absence can mean missing provider history, not no previous meetings.',
                           'Card histories, referee profiles and final lineups still require source checks.',
                           'Volleyball scores must be verified as sets before set-frequency analysis.']}

def markdown(report):
    def clean(value): return str(value).replace('|', '/').replace('\n', ' ')
    lines = [f"# Préparation du {report['date']} — Europe/Brussels", '',
             'Analyse à faire dans le chat. Aucun ticket sélectionné ou publié.', '',
             f"Football : {report['counts']['football']} · Volley : {report['counts']['volleyball']} · INCOMPLETE_ANALYSIS", '',
             '| Heure belge | Sport / compétition | Match | Lignes de cote | Historique D / E | H2H |',
             '|---|---|---|---:|---|---|']
    for event in report['fixtures']:
        when = parse_time(event['commence_time']).strftime('%H:%M')
        lines.append(f"| {when} | {clean(event['sport'] + ' / ' + event['league'])} | {clean(event['home'])} – {clean(event['away'])} | {len(event['odds_rows'])} | {len(event['last10_home'])}/10 · {len(event['last10_away'])}/10 | {len(event['last10_h2h'])}/10 |")
    volley_events = [e for e in report['fixtures'] if e['sport'] == 'volleyball']
    if volley_events:
        lines += ['', '## Volley : couverture des handicaps sets', '', '| Match | Forme D / E vérifiée | H2H vérifiés | D −1,5 / +1,5 | E −1,5 / +1,5 |', '|---|---|---|---|---|']
        for e in volley_events:
            p = e['volley_handicap_profiles']
            h, a = p['home_form'], p['away_form']
            lines.append(f"| {clean(e['home'])} – {clean(e['away'])} | {h['sample_size']}/10 · {a['sample_size']}/10 | {p['home_h2h']['sample_size']}/10 | {h['minus_1_5_covers']}/{h['sample_size']} · {h['plus_1_5_covers']}/{h['sample_size']} | {a['minus_1_5_covers']}/{a['sample_size']} · {a['plus_1_5_covers']}/{a['sample_size']} |")
        lines += ['', 'Fréquences historiques descriptives, pas une probabilité A. Effectifs, adversaires et lieu restent à vérifier.']
    if report.get('referee_counts'):
        lines += ['', '## Arbitres et contrôle cartons', '', '| Match | Arbitre | Statut | Source |', '|---|---|---|---|']
        for event in report['fixtures']:
            if event['sport'] != 'football': continue
            ref = event['referee']
            lines.append(f"| {clean(event['home'])} – {clean(event['away'])} | {clean(ref['name'] or 'À confirmer')} | {ref['status']} | {clean(ref['source_url'] or '—')} |")
        lines += ['', '### Disponibilité des sources', '']
        lines += [f"- {source['name']}: {source['status']} — {source['url']}" for source in report.get('referee_sources', [])]
    if report['unmatched_reference_fixtures']:
        lines += ['', '## Rencontres Flashscore non rapprochées automatiquement', '', 'Un écart peut provenir du nom des équipes, de la couverture ou du calendrier.']
        lines += [f"- {clean(e['home'])} – {clean(e['away'])} ({e['sport']})" for e in report['unmatched_reference_fixtures']]
    lines += ['', '## Limites', ''] + ['- ' + item for item in report['limitations']]
    return '\n'.join(lines) + '\n'

def write_preparation(report, directory='scan-output'):
    out = Path(directory)
    out.mkdir(parents=True, exist_ok=True)
    (out / 'daily-preparation.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    (out / 'daily-preparation.md').write_text(markdown(report))
