#!/usr/bin/env python3
"""Audit the actual collected data before using it for statistical decisions."""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data" / "v2"

def audit(coverage, scan):
    comps = coverage.get("competitions") or []
    errors = coverage.get("errors") or []
    teams = scan.get("teams") or []
    full = sum(bool(t.get("complete_window")) for t in teams)
    completed = int(coverage.get("finished") or 0)
    findings = {
        "status": "usable_for_exploration" if completed and full else "insufficient",
        "league_seasons_with_results": sum(c.get("matches", 0) > 0 for c in comps),
        "finished_matches": completed,
        "teams_analyzed": len(teams),
        "teams_with_10_matches": full,
        "teams_with_incomplete_windows": len(teams) - full,
        "collection_errors": len(errors),
        "warnings": [],
        "ready_for_betting": False
    }
    if errors:
        findings["warnings"].append("Some competitions failed collection; inspect coverage.json errors.")
    if not full:
        findings["warnings"].append("No team has a complete 10-match window.")
    if completed == 0:
        findings["warnings"].append("No completed match with a usable final score.")
    findings["warnings"].append("Cup coverage, referee/cards, volleyball and calibrated probabilities not verified.")
    return findings

def main():
    coverage = json.loads((DATA / "coverage.json").read_text(encoding="utf-8"))
    scan = json.loads((DATA / "team_scan.json").read_text(encoding="utf-8"))
    result = audit(coverage, scan)
    (DATA / "quality_gate.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False))
    if result["status"] == "insufficient":
        raise SystemExit("Insufficient usable coverage: quality_gate.json generated")

if __name__ == "__main__":
    main()
