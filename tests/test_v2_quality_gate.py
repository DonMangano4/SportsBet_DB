import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from v2_quality_gate import audit

class QualityGateTests(unittest.TestCase):
    def test_empty_fails_closed(self):
        result = audit({"finished": 0, "competitions": [], "errors": []}, {"teams": []})
        self.assertEqual(result["status"], "insufficient")
        self.assertFalse(result["ready_for_betting"])

    def test_observed_rates_never_certify_betting(self):
        result = audit({"finished": 10, "competitions": [{"matches": 10}], "errors": []},
                       {"teams": [{"complete_window": True}]})
        self.assertEqual(result["status"], "usable_for_exploration")
        self.assertFalse(result["ready_for_betting"])

if __name__ == "__main__":
    unittest.main()
