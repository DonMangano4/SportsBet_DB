import sys,unittest
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import apisports as aps
import daily_results as dr
import daily_digest as dd

class ParseTests(unittest.TestCase):
    def test_football_uses_90_minute_score(self):
        g=aps.parse_football({"fixture":{"id":1,"status":{"short":"AET"},"date":"x"},"teams":{"home":{"name":"A"},"away":{"name":"B"}},
            "goals":{"home":3,"away":2},"score":{"fulltime":{"home":2,"away":2}},"league":{"name":"L","country":"C"}})
        self.assertEqual((g["hs"],g["as"],g["completed"]),(2,2,True))
    def test_football_not_finished(self):
        g=aps.parse_football({"fixture":{"id":1,"status":{"short":"NS"}},"teams":{"home":{"name":"A"},"away":{"name":"B"}},"goals":{"home":None,"away":None},"score":{}})
        self.assertFalse(g["completed"])
    def test_volley_sets(self):
        g=aps.parse_volley({"id":9,"status":{"short":"FT"},"date":"2026-12-09T05:00:00+00:00","teams":{"home":{"name":"Daejeon JKJ W"},"away":{"name":"SOOP SOOPers W"}},
            "scores":{"home":1,"away":3},"league":{"name":"Volleyball League Women"},"country":{"name":"South-Korea"}})
        self.assertEqual((g["hs"],g["as"],g["completed"]),(1,3,True))
    def test_no_key_means_empty_and_no_call(self):
        before=aps.CALLS
        self.assertEqual(aps.fetch(["2026-12-09"],key=""),[])
        self.assertEqual(aps.CALLS,before)

class NameTests(unittest.TestCase):
    def test_korean_betano_names_match_flashscore_names(self):
        self.assertTrue(dr.team_match("Daejeon KGC","Daejeon JKJ W"))
        self.assertTrue(dr.team_match("Gwangju Soopers","SOOP SOOPers W"))
    def test_unrelated_teams_do_not_match(self):
        self.assertFalse(dr.team_match("Daejeon KGC","Busan OK Samsung Blue Fangs"))

class KoreaSettlementTests(unittest.TestCase):
    EV={"home":"Daejeon JKJ W","away":"SOOP SOOPers W","hs":1,"as":3,"time":"2026-12-09T05:00:00+00:00","completed":True}
    def leg(self,label,line): return {"market_type":"Handicap sets","selection_label":label,"line":line,"direction":None}
    def test_gwangju_plus_handicap_wins_and_daejeon_loses(self):
        ev=dr.find_volley([self.EV],"Daejeon KGC – Gwangju Soopers","2026-12-09")
        self.assertIsNotNone(ev)
        self.assertEqual(dr.evaluate_volley(self.leg("Gwangju Soopers handicap +1,5",1.5),ev)[0],"won")
        self.assertEqual(dr.evaluate_volley(self.leg("Daejeon KGC handicap +1,5",1.5),ev)[0],"lost")

class CrossTests(unittest.TestCase):
    SCHED=[{"sport":"football","home":"Liverpool","away":"Sunderland","country":"England","league":"Premier League"}]
    def leg(self,home,away): return {"sport":"football","home":home,"away":away,"score":80,"validated":True}
    def test_found_is_confirmed(self):
        l=dd.cross_check(self.leg("Liverpool","Sunderland AFC"),self.SCHED)
        self.assertTrue(l["crossed"]); self.assertEqual(l["score"],80); self.assertIn("Premier League",l["league_api"])
    def test_missing_match_is_capped_and_unvalidated(self):
        l=dd.cross_check(self.leg("Foo","Bar"),self.SCHED)
        self.assertFalse(l["crossed"]); self.assertEqual(l["score"],dd.NOT_CROSSED_CAP); self.assertFalse(l["validated"])
    def test_empty_schedule_changes_nothing(self):
        l=dd.cross_check(self.leg("Foo","Bar"),[])
        self.assertNotIn("crossed",l); self.assertTrue(l["validated"])
    def test_sport_must_match(self):
        l=dd.cross_check({"sport":"volleyball","home":"Liverpool","away":"Sunderland","score":80,"validated":True},self.SCHED)
        self.assertFalse(l["crossed"])

if __name__=="__main__": unittest.main()
