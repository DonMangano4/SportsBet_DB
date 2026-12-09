import sys,unittest,json
from datetime import datetime,timezone,timedelta
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import daily_results as dr
import digest_log as dl
import closing_snapshot as cs

class VolleyTests(unittest.TestCase):
    EV={"home":"Conegliano","away":"Milano","hs":3,"as":2,"time":"2026-12-08T20:30:00+01:00"}
    def leg(self,label,line): return {"market_type":"Handicap sets","selection_label":label,"line":line,"direction":None}
    def test_plus_handicap_covers_a_five_set_loss(self):
        self.assertEqual(dr.evaluate_volley(self.leg("Milano handicap +1,5",1.5),self.EV)[0],"won")
    def test_minus_handicap_fails_on_five_sets(self):
        self.assertEqual(dr.evaluate_volley(self.leg("Conegliano handicap -1,5",-1.5),self.EV)[0],"lost")
    def test_find_volley_by_day_and_teams(self):
        self.assertIs(dr.find_volley([self.EV],"Conegliano – Milano","2026-12-08"),self.EV)
        self.assertIsNone(dr.find_volley([self.EV],"Conegliano – Milano","2026-12-01"))
    def test_unreadable_market_returns_none(self):
        self.assertIsNone(dr.evaluate_volley({"market_type":"Buts match","selection_label":"x","line":1.5},self.EV))

class CalibrationTests(unittest.TestCase):
    def test_tiers_and_empty(self):
        self.assertEqual(dr.calibration_line([]),"")
        rows=[{"solidity":80,"status":"won"},{"solidity":75,"status":"lost"},{"solidity":55,"status":"won"},{"solidity":30,"status":"lost"},{"solidity":90,"status":"pending"}]
        txt=dr.calibration_line(rows)
        self.assertIn("🟢 Solide 1/2 (50 %)",txt); self.assertIn("🟡 Correct 1/1",txt); self.assertIn("🔴 Fragile 0/1",txt); self.assertIn("4 jambes",txt)

class DigestLogTests(unittest.TestCase):
    DIGEST={"date":"2026-12-09","all_legs":[
        {"event_id":"e1","family":"team_goals","team":"Liverpool","line":1.5,"odds":1.47,"home":"Liverpool","away":"Porto","league":"UCL","score":71,
         "validated":False,"model":.7,"market":.68,"kickoff_iso":"2026-12-09T21:00:00+01:00","ref":{"sk":"soccer_uefa","market":"team_totals","team":"Liverpool","side":"Over","line":1.5}},
        {"event_id":"e2","family":"set_handicap","team":"Milano","line":1.5,"odds":1.3,"home":"A","away":"Milano","league":"LVF","score":55,"validated":True,"model":.8,"market":.75,"kickoff_iso":"","ref":{}},
        {"event_id":"e3","family":"match_cards","team":None,"line":3.5,"odds":1.4,"score":50}]}
    def test_rows_and_sql(self):
        rows=dl.build_rows(self.DIGEST)
        self.assertEqual(len(rows),2)   # les cartons ne sont pas suivis
        a=rows[0]; self.assertEqual(a["selection_label"],"Liverpool +1,5 buts"); self.assertEqual(a["kickoff"],"2026-12-09T20:00:00Z")
        self.assertEqual(rows[1]["selection_label"],"Milano handicap +1,5"); self.assertEqual(rows[1]["validated"],1)
        sql=dl.insert_sql(a,"o'brien@x.com","2026-12-09T08:30:00Z")
        self.assertIn("INSERT OR IGNORE",sql); self.assertIn("o''brien",sql); self.assertIn("'digest'",sql)
        self.assertEqual(json.loads(a["meta"])["market"],"team_totals")

class ClosingTests(unittest.TestCase):
    PAYLOAD={"bookmakers":[
        {"key":"pinnacle","title":"Pinnacle","markets":[{"key":"team_totals","team":"Liverpool","outcomes":[{"name":"Over","point":1.5,"price":-200},{"name":"Under","point":1.5,"price":170}]}]},
        {"key":"bet365","title":"bet365","markets":[{"key":"team_totals","team":"Liverpool","outcomes":[{"name":"Over","point":1.5,"price":-180}]}]}]}
    def test_reference_is_mean_of_two_books(self):
        ref=cs.find_ref_odds(self.PAYLOAD,{"market":"team_totals","team":"Liverpool","side":"Over","line":1.5,"market_description":None})
        self.assertAlmostEqual(ref,(1.5+1+100/180)/2,places=3)
    def test_other_line_not_matched(self):
        self.assertIsNone(cs.find_ref_odds(self.PAYLOAD,{"market":"team_totals","team":"Liverpool","side":"Over","line":2.5}))
    def test_due_window(self):
        now=datetime(2026,12,9,19,0,tzinfo=timezone.utc)
        mk=lambda m:{"kickoff":(now+timedelta(minutes=m)).strftime("%Y-%m-%dT%H:%M:%SZ")}
        self.assertEqual(len(cs.due([mk(30),mk(120),mk(-5)],now)),1)

if __name__=="__main__": unittest.main()
