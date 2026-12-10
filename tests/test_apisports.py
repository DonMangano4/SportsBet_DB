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

class CoverageAndRateTests(unittest.TestCase):
    def test_unreadable_sport_never_marks_leg_not_crossed(self):
        sched=[{"sport":"volleyball","home":"A","away":"B","country":"","league":""}]   # la liste football a échoué
        l=dd.cross_check({"sport":"football","home":"Leverkusen","away":"Besiktas","score":79,"validated":True},sched,covered={"volleyball"})
        self.assertNotIn("crossed",l); self.assertEqual(l["score"],79); self.assertTrue(l["validated"])
    def test_covered_sports_reflect_failures(self):
        aps.FAILED.clear(); aps.FAILED.add(("football","2026-12-10"))
        try: self.assertEqual(aps.covered_sports(),{"volleyball"})
        finally: aps.FAILED.clear()
    def test_rate_limit_is_retried_once_after_waiting(self):
        import io,json as j,time as t
        from unittest import mock
        answers=[{"errors":{"rateLimit":"Too many requests"}},{"errors":[],"response":[1]}]
        class R(io.BytesIO):
            def __enter__(s): return s
            def __exit__(s,*a): pass
        def fake(req,timeout=0): return R(j.dumps(answers.pop(0)).encode())
        sleeps=[]
        with mock.patch.object(aps.urllib.request,"urlopen",fake), mock.patch.object(aps.time,"sleep",lambda x:sleeps.append(x)):
            self.assertEqual(aps._get("http://x",{},"k"),[1])
        self.assertIn(62,sleeps)
    def test_budget_reserve(self):
        old=aps.CALLS
        try:
            aps.CALLS=aps.MAX_CALLS-6; self.assertFalse(aps.budget_left(reserve=6)); self.assertTrue(aps.budget_left())
        finally: aps.CALLS=old

if __name__=="__main__": unittest.main()
