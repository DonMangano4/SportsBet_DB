#!/usr/bin/env python3
"""Compute auditable historical frequencies, not betting probabilities."""
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "v2"

def parse_date(value):
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt
    except (ValueError, TypeError):
        return None

def analyze(matches, as_of=None, window=10):
    as_of = as_of or datetime.now(timezone.utc)
    teams = defaultdict(list)
    skipped = {"missing_date": 0, "future_or_unfinished": 0, "invalid_score": 0}
    for match in matches:
        date = parse_date(match.get("date"))
        if date is None:
            skipped["missing_date"] += 1
            continue
        if date > as_of or not match.get("finished"):
            skipped["future_or_unfinished"] += 1
            continue
        hg, ag = match.get("home_goals"), match.get("away_goals")
        if any(type(x) is not int or x < 0 for x in (hg, ag)):
            skipped["invalid_score"] += 1
            continue
        for side in ("home", "away"):
            team_id = match.get(side + "_id")
            if team_id is None:
                continue
            key = f"{match.get('source', 'unknown')}:{team_id}"
            teams[key].append((date, match, side))
    output = []
    for key, games in sorted(teams.items()):
        recent = sorted(games, key=lambda x: (x[0], str(x[1].get("id"))), reverse=True)[:window]
        if not recent:
            continue
        n = len(recent)
        gf = [m["home_goals"] if side == "home" else m["away_goals"] for _, m, side in recent]
        ga = [m["away_goals"] if side == "home" else m["home_goals"] for _, m, side in recent]
        def freq(predicate):
            count = sum(bool(predicate(a, b)) for a, b in zip(gf, ga))
            return {"count": count, "matches": n, "frequency": round(count / n, 4)}
        output.append({
            "team_key": key, "team": recent[0][1].get(recent[0][2]),
            "matches_available": n, "complete_window": n == window,
            "last_match_date": recent[0][0].isoformat(),
            "match_ids": [m.get("id") for _, m, _ in recent],
            "markets": {
                "team_over_0_5": freq(lambda a, b: a >= 1),
                "team_over_1_5": freq(lambda a, b: a >= 2),
                "team_under_1_5": freq(lambda a, b: a <= 1),
                "match_over_1_5": freq(lambda a, b: a + b >= 2),
                "match_over_2_5": freq(lambda a, b: a + b >= 3),
                "match_under_2_5": freq(lambda a, b: a + b <= 2),
                "btts_yes": freq(lambda a, b: a > 0 and b > 0),
                "btts_no": freq(lambda a, b: a == 0 or b == 0)
            },
            "note": "Observed frequencies only; not calibrated probabilities."
        })
    return {"as_of": as_of.isoformat(), "window": window, "teams": output, "skipped": skipped}

def main():
    source = DATA / "matches.json"
    if not source.exists():
        raise SystemExit("Missing data/v2/matches.json: run v2_free_collector.py first")
    matches = json.loads(source.read_text(encoding="utf-8"))
    result = analyze(matches)
    target = DATA / "team_scan.json"
    target.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Analyzed {len(result['teams'])} teams; full 10-match windows: {sum(x['complete_window'] for x in result['teams'])}")

if __name__ == "__main__":
    main()
