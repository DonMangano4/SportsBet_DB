#!/usr/bin/env python3
"""Free OpenLigaDB collector; no third-party Python packages."""
import argparse
import json
import os
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

BASE = "https://api.openligadb.de"
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "v2"
HEADERS = {"User-Agent": "SportsBetDB-V2-free-data/1.0"}

def fetch(path):
    req = urllib.request.Request(BASE + path, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=40) as response:
        return json.load(response)

def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def final_score(match):
    for result in match.get("matchResults") or []:
        if result.get("resultTypeKind") == "After90Minutes":
            return result.get("pointsTeam1"), result.get("pointsTeam2")
    return None, None

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seasons", nargs="+", type=int, default=[2025, 2026])
    parser.add_argument("--max-leagues", type=int, default=12, help="Safety cap per season; 0 for all")
    parser.add_argument("--sleep", type=float, default=1.2)
    args = parser.parse_args()
    if args.max_leagues < 0 or args.sleep < 1:
        parser.error("max-leagues must be >= 0 and sleep >= 1 second")
    OUT.mkdir(parents=True, exist_ok=True)
    summary = {"generated_at": datetime.now(timezone.utc).isoformat(), "source": "OpenLigaDB",
               "seasons": args.seasons, "competitions": [], "errors": [], "limitations": [
                   "Community-maintained results; verify before betting.",
                   "No cards, referee or volleyball statistics.",
                   "Cross-provider team matching not implemented.",
                   "Observed rates are not calibrated probabilities."
               ]}
    records = {}
    for season in args.seasons:
        try:
            leagues = fetch(f"/getavailableleagues/{season}")
            if not isinstance(leagues, list):
                raise ValueError("Invalid leagues response")
        except Exception as exc:
            summary["errors"].append({"season": season, "error": str(exc)})
            continue
        leagues = sorted((x for x in leagues if x.get("leagueShortcut")),
                         key=lambda x: (x.get("leagueName") or "", x["leagueShortcut"]))
        selected = leagues[:args.max_leagues] if args.max_leagues else leagues
        for league in selected:
            code = league["leagueShortcut"]
            try:
                time.sleep(args.sleep)
                matches = fetch(f"/getmatchdata/{code}/{season}")
                if not isinstance(matches, list):
                    raise ValueError("Invalid matches response")
                count = 0
                for m in matches:
                    if not isinstance(m, dict) or not m.get("matchID"):
                        continue
                    home, away = m.get("team1") or {}, m.get("team2") or {}
                    hg, ag = final_score(m)
                    record = {"id": "openligadb:" + str(m["matchID"]), "source": "openligadb",
                        "competition": m.get("leagueName"), "competition_code": code,
                        "season": season, "date": m.get("matchDateTimeUTC") or m.get("matchDateTime"),
                        "home": home.get("teamName"), "away": away.get("teamName"),
                        "home_id": home.get("teamId"), "away_id": away.get("teamId"),
                        "home_goals": hg, "away_goals": ag,
                        "finished": bool(m.get("matchIsFinished") and hg is not None and ag is not None)}
                    records[record["id"]] = record
                    count += 1
                summary["competitions"].append({"season": season, "code": code,
                    "name": league.get("leagueName"), "matches": count})
            except Exception as exc:
                summary["errors"].append({"season": season, "code": code, "error": str(exc)})
    normalized = sorted(records.values(), key=lambda m: (m.get("date") or "", m["id"]))
    summary["matches"] = len(normalized)
    summary["finished"] = sum(m["finished"] for m in normalized)
    save(OUT / "coverage.json", summary)
    save(OUT / "matches.json", normalized)
    print(f"Collected {len(normalized)} matches across {len(summary['competitions'])} league-seasons; errors={len(summary['errors'])}")
    if not normalized:
        raise SystemExit("No match data: check coverage.json")

if __name__ == "__main__":
    main()
