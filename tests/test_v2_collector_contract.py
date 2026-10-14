#!/usr/bin/env python3
"""Offline checks for V2 collector and audit pipeline; no network calls."""
import unittest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import v2_free_collector as collector
from v2_quality_gate import audit

class CollectorAndQualityTests(unittest.TestCase):
    def test_final_score_uses_regulation_result(self):
        match = {"matchResults": [
            {"resultTypeKind": "AtHalfTime", "pointsTeam1": 0, "pointsTeam2": 0},
            {"resultTypeKind": "After90Minutes", "pointsTeam1": 2, "pointsTeam2": 1}]}
        self.assertEqual(collector.final_score(match), (2, 1))

    def test_no_regulation_score(self):
        self.assertEqual(collector.final_score({"matchResults": []}), (None, None))

    def test_source_failure_never_qualifies_for_betting(self):
        report = audit({"finished": 0, "competitions": [], "errors": [{"code":"x"}]},
                       {"teams": []})
        self.assertEqual(report["status"], "insufficient")
        self.assertEqual(report["collection_errors"], 1)
        self.assertFalse(report["ready_for_betting"])

    def test_collector_default_cap_is_explicit(self):
        # The workflow default is intentionally limited: broader collection
        # requires a separate coverage design and provider validation.
        with open(".github/workflows/v2-free-data.yml", encoding="utf-8") as f:
            workflow = f.read()
        self.assertIn('default: "12"', workflow)

if __name__ == "__main__":
    unittest.main()
