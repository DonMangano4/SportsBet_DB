import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from v2_team_scan import analyze

class TeamScanTests(unittest.TestCase):
    def test_excludes_future_unfinished_and_keeps_direction(self):
        base = {"source":"openligadb", "home":"A", "home_id":1, "away":"B", "away_id":2}
        rows = [
            dict(base, id="a", date="2026-01-01T12:00:00Z", finished=True, home_goals=2, away_goals=0),
            dict(base, id="b", date="2026-01-02T12:00:00Z", finished=True, home_goals=0, away_goals=1),
            dict(base, id="c", date="2026-11-01T12:00:00Z", finished=True, home_goals=9, away_goals=9),
            dict(base, id="d", date="2026-01-03T12:00:00Z", finished=False, home_goals=4, away_goals=4)
        ]
        result = analyze(rows, datetime(2026, 10, 14, tzinfo=timezone.utc))
        a = next(t for t in result["teams"] if t["team_key"] == "openligadb:1")
        self.assertEqual(a["matches_available"], 2)
        self.assertEqual(a["markets"]["team_over_1_5"]["count"], 1)
        self.assertEqual(a["markets"]["btts_no"]["count"], 2)
        self.assertFalse(a["complete_window"])
        self.assertEqual(result["skipped"]["future_or_unfinished"], 2)

if __name__ == "__main__":
    unittest.main()
