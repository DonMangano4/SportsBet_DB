import sys
import unittest
from pathlib import Path
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from simple_combinations import build_combinations, build_daily_shortlist

class DailyCombosTests(unittest.TestCase):
    def test_three_simple_legs_near_two(self):
        start=(datetime.now(ZoneInfo("Europe/Brussels"))+timedelta(days=1)).isoformat()
        fixtures=[{"event_id":str(i),"commence_time":start,"last10_home":[{}]*10,"last10_away":[{}]*10} for i in range(3)]
        odds=[1.32,1.24,1.23]
        candidates=[{"sport":"football","event_id":str(i),"match":f"Game {i}",
            "family":"team_goals" if i==0 else "match_goals","side":"Over",
            "line":1.5,"ref":odds[i],"model_probability":0.83,
            "market_prob_devig":0.80,"context_confidence":0.80,"status":"BET"} for i in range(3)]
        result=build_combinations(candidates,fixtures,"2026-10-17")
        self.assertTrue(any(len(c["legs"])==3 and c["all_evidence_validated"] and
                            2.0<=c["reference_odds"]<=2.6 for c in result["top_combinations"]))
        self.assertFalse(result["publication_allowed"])

    def test_no_same_match_twice(self):
        start=(datetime.now(ZoneInfo("Europe/Brussels"))+timedelta(days=1)).isoformat()
        f=[{"event_id":"1","commence_time":start,"last10_home":[{}]*10,"last10_away":[{}]*10}]
        c=[{"sport":"football","event_id":"1","match":"A-B","family":"team_goals",
            "side":"Over","line":0.5,"ref":1.5,"model_probability":0.8,
            "market_prob_devig":0.75,"context_confidence":0.8,"status":"BET"}]*2
        self.assertEqual(build_combinations(c,f,"2026-10-17")["combinations_in_range"],0)

    def test_shortlist_prioritizes_simple_markets_and_unique_fixtures(self):
        start=(datetime.now(ZoneInfo("Europe/Brussels"))+timedelta(days=1)).isoformat()
        fixtures=[{"event_id":str(i),"sport":"football","commence_time":start,
                   "last10_home":[{}]*10,"last10_away":[{}]*10} for i in range(7)]
        candidates=[]
        for i in range(7):
            for line in (0.5,1.5,2.5):
                candidates.append({"sport":"football","event_id":str(i),
                    "match":f"Game {i}","family":"team_goals","team":"Home",
                    "side":"Over","line":line,"ref":1.4})
        result=build_daily_shortlist(candidates,fixtures,"2026-10-20")
        self.assertEqual(result["available"],6)
        self.assertEqual(len({x["event_id"] for x in result["selections"]}),6)
        self.assertTrue(all(x["line"]==0.5 for x in result["selections"]))
        self.assertFalse(result["publication_allowed"])

    def test_shortlist_excludes_started_and_unsupported_markets(self):
        past=(datetime.now(ZoneInfo("Europe/Brussels"))-timedelta(hours=1)).isoformat()
        f=[{"event_id":"1","sport":"football","commence_time":past,
            "last10_home":[{}]*10,"last10_away":[{}]*10}]
        c=[{"sport":"football","event_id":"1","family":"match_goals",
            "side":"Over","line":1.5,"ref":1.5}]
        self.assertEqual(build_daily_shortlist(c,f,"2026-10-20")["available"],0)

    def test_cards_require_confirmed_referee_and_volley_verified_sets(self):
        start=(datetime.now(ZoneInfo("Europe/Brussels"))+timedelta(days=1)).isoformat()
        fixtures=[
            {"sport":"football","event_id":"card","commence_time":start,
             "referee":{"status":"PENDING_OFFICIAL_CONFIRMATION"}},
            {"sport":"volleyball","event_id":"volley","commence_time":start,
             "coverage":{"volley_score_units":"UNVERIFIED"}}]
        candidates=[
            {"sport":"football","event_id":"card","family":"match_cards",
             "side":"Over","line":4.5,"ref":1.5},
            {"sport":"volleyball","event_id":"volley","family":"set_handicap",
             "side":"Home","line":-1.5,"ref":1.5}]
        self.assertEqual(build_daily_shortlist(candidates,fixtures,"2026-10-20")["available"],0)
        fixtures[0]["referee"]={"status":"CONFIRMED","name":"Test referee"}
        fixtures[1]["coverage"]["volley_score_units"]="VERIFIED_SETS"
        result=build_daily_shortlist(candidates,fixtures,"2026-10-20")
        self.assertEqual(result["available"],2)
        self.assertEqual({x["family"] for x in result["selections"]},
                         {"match_cards","set_handicap"})
        self.assertTrue(all(x["status"]=="REVIEW_REQUIRED" for x in result["selections"]))

if __name__=="__main__":unittest.main()
