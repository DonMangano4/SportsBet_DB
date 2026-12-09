import sys,unittest,datetime as dt
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from publication_state import stop_active
import daily_results as dr

D=dt.date(2026,12,9)
class StopTests(unittest.TestCase):
    def test_no_stop_by_default(self): self.assertEqual(stop_active({"publication":{"stop_until":None}},D),(False,None))
    def test_old_format_never_blocks(self): self.assertEqual(stop_active({"engine_state":{"publication_status":"STOP_AUDIT_REQUIRED"}},D),(False,None))
    def test_stop_expires_by_itself(self):
        d={"publication":{"stop_until":"2026-12-09","reason":"audit"}}
        self.assertEqual(stop_active(d,D),(True,"audit"))
        self.assertEqual(stop_active(d,dt.date(2026,12,10)),(False,None))
    def test_invalid_date_fails_closed(self): self.assertTrue(stop_active({"publication":{"stop_until":"demain"}},D)[0])
    def test_loss_streak_notice(self):
        self.assertIn("jusqu'au 12/12",dr.loss_streak_notice(["lost","lost","won"],D))
        self.assertEqual(dr.loss_streak_notice(["lost","won"],D),"")
        self.assertEqual(dr.loss_streak_notice(["lost"],D),"")
if __name__=="__main__": unittest.main()
