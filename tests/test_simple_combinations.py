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
            "line":1.5,"ref":odds[i],"model_probability":0.86,
            "market_prob_devig":0.76,"context_confidence":0.80,"status":"BET",
            "edge":0.10,"ev":0.86*odds[i]-1} for i in range(3)]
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

class ValueRankingTests(unittest.TestCase):
    @staticmethod
    def _start():
        return (datetime.now(ZoneInfo("Europe/Brussels"))+timedelta(days=1)).isoformat()

    @staticmethod
    def _candidate(event_id,odds,probability,**extra):
        base={"sport":"football","event_id":event_id,"match":f"Game {event_id}","family":"team_goals",
              "team":"Home","side":"Over","line":0.5 if extra.pop("small",False) else 1.5,"ref":odds,
              "model_probability":probability,"market_prob_devig":probability-0.05,
              "context_confidence":0.8,"status":"BET","ev":probability*odds-1,
              "edge":0.05}
        base.update(extra)
        return base

    def test_combinations_are_ranked_by_joint_ev_not_joint_probability(self):
        fixtures=[{"event_id":e,"sport":"football","commence_time":self._start(),
                   "last10_home":[{}]*10,"last10_away":[{}]*10} for e in "XYZ"]
        candidates=[self._candidate("X",1.25,0.83),self._candidate("Y",1.62,0.74),
                    self._candidate("Z",1.40,0.78)]
        top=build_combinations(candidates,fixtures,"2026-10-17")["top_combinations"]
        self.assertEqual({l["event_id"] for l in top[0]["legs"]},{"Y","Z"})
        evs=[c["model_joint_ev_independence_assumption"] for c in top]
        self.assertEqual(evs,sorted(evs,reverse=True))

    def test_shortlist_prefers_higher_ev_over_odds_near_1_40(self):
        fixtures=[{"event_id":e,"sport":"football","commence_time":self._start(),
                   "last10_home":[{}]*10,"last10_away":[{}]*10} for e in ("A","B")]
        candidates=[self._candidate("A",1.40,0.73,small=True),   # EV +2.2 %, price "comfortable"
                    self._candidate("B",1.90,0.62,small=True)]   # EV +17.8 %
        # B would be filtered by the 0.72 floor in combinations; the shortlist ranks on evidence first.
        shortlist=build_daily_shortlist(candidates,fixtures,"2026-10-20",size=1)
        self.assertEqual(shortlist["selections"][0]["event_id"],"B")
        self.assertAlmostEqual(shortlist["selections"][0]["ev"],0.62*1.9-1)

    def test_missing_ev_never_outranks_a_measured_ev(self):
        fixtures=[{"event_id":e,"sport":"football","commence_time":self._start(),
                   "last10_home":[{}]*10,"last10_away":[{}]*10} for e in ("A","B")]
        measured=self._candidate("A",1.50,0.70,small=True)
        unmeasured=self._candidate("B",1.50,0.90,small=True); unmeasured.pop("ev"); unmeasured["model_probability"]=None
        shortlist=build_daily_shortlist([unmeasured,measured],fixtures,"2026-10-20",size=1)
        self.assertEqual(shortlist["selections"][0]["event_id"],"A")

class NoRandomCombinationTests(unittest.TestCase):
    """A combination may only contain legs that passed EVERY validation gate."""
    @staticmethod
    def _fixtures(ids, home=10, away=10):
        start=(datetime.now(ZoneInfo("Europe/Brussels"))+timedelta(days=1)).isoformat()
        return [{"event_id":i,"sport":"football","commence_time":start,
                 "last10_home":[{}]*home,"last10_away":[{}]*away} for i in ids]

    @staticmethod
    def _leg(event_id,odds=1.45,probability=0.80,**over):
        base={"sport":"football","event_id":event_id,"match":f"Game {event_id}","family":"team_goals",
              "team":"Home","side":"Over","line":1.5,"ref":odds,"model_probability":probability,
              "market_prob_devig":probability-0.07,"context_confidence":0.80,"status":"BET",
              "edge":0.07,"ev":probability*odds-1}
        base.update(over)
        return base

    def test_fully_validated_legs_give_a_combination(self):
        r=build_combinations([self._leg("A"),self._leg("B")],self._fixtures("AB"),"2026-12-07")
        self.assertEqual(r["verdict"],"COMBO_AVAILABLE")
        self.assertEqual(r["validated_combinations"],1)
        self.assertEqual(r["top_combinations"][0]["status"],"VALIDATED")
        self.assertIsNone(r["no_bet_reason"])

    def test_each_missing_gate_blocks_the_leg_and_yields_no_bet(self):
        cases={
            "no model probability":{"model_probability":None},
            "no devig market":{"market_prob_devig":None},
            "edge below minimum":{"edge":0.01},
            "ev below minimum":{"ev":0.01},
            "ev missing":{"ev":None},
            "low context confidence":{"context_confidence":0.60},
            "status not BET":{"status":"WATCH"},
        }
        for name,change in cases.items():
            with self.subTest(name):
                legs=[self._leg("A"),self._leg("B",**change)]
                r=build_combinations(legs,self._fixtures("AB"),"2026-12-07")
                self.assertEqual(r["verdict"],"NO_BET")
                self.assertEqual(r["top_combinations"],[])
                self.assertEqual(r["validated_combinations"],0)
                self.assertEqual(r["no_bet_reason"],"NO_FULLY_VALIDATED_COMBINATION")

    def test_incomplete_history_blocks_the_leg(self):
        fixtures=self._fixtures("A")+self._fixtures("B",home=9)
        r=build_combinations([self._leg("A"),self._leg("B")],fixtures,"2026-12-07")
        self.assertEqual(r["verdict"],"NO_BET")
        self.assertEqual(r["top_combinations"],[])

    def test_unvalidated_combinations_are_counted_but_never_listed(self):
        legs=[self._leg("A"),self._leg("B"),self._leg("C",edge=0.01,ev=0.01)]
        r=build_combinations(legs,self._fixtures("ABC"),"2026-12-07")
        self.assertGreater(r["unvalidated_combinations_hidden"],0)
        for combo in r["top_combinations"]:
            self.assertTrue(combo["all_evidence_validated"])
            self.assertNotIn("C",{l["event_id"] for l in combo["legs"]})
            self.assertTrue(all(l["validated"] and not l["validation_failures"] for l in combo["legs"]))

    def test_shortlist_marks_validated_and_unvalidated_picks(self):
        fixtures=self._fixtures("AB")
        for f in fixtures: f["sport"]="football"
        good=self._leg("A",odds=1.40,small=None) if False else self._leg("A",odds=1.40)
        weak=self._leg("B",odds=1.40,model_probability=None,edge=None,ev=None,status="NO_BET_INDEPENDENT_A_REQUIRED")
        for c in (good,weak): c["line"]=0.5
        picks={p["event_id"]:p for p in build_daily_shortlist([good,weak],fixtures,"2026-12-07")["selections"]}
        self.assertTrue(picks["A"]["validated"])
        self.assertFalse(picks["B"]["validated"])

if __name__=="__main__":unittest.main()


class CandidateValidatedTests(unittest.TestCase):
    def test_display_filter_matches_leg_rule(self):
        from simple_combinations import candidate_validated
        ten=[{}]*10
        fx={"1":{"last10_home":ten,"last10_away":ten},"2":{"last10_home":ten[:3],"last10_away":ten}}
        good={"event_id":"1","sport":"football","model_probability":.85,"market_prob_devig":.75,"edge":.10,"ev":.1,"context_confidence":.8,"status":"BET"}
        self.assertTrue(candidate_validated(good,fx))
        self.assertFalse(candidate_validated({**good,"event_id":"2"},fx))      # history incomplete
        self.assertFalse(candidate_validated({**good,"edge":.01},fx))           # edge too low
        self.assertFalse(candidate_validated({**good,"event_id":"9"},fx))       # unknown fixture
        self.assertFalse(candidate_validated({"event_id":"1","sport":"football","status":"WATCH"},fx))
        self.assertFalse(candidate_validated({**good,"event_id":"2","sport":"volleyball"},fx))  # volleyball needs its history too
        self.assertTrue(candidate_validated({**good,"sport":"volleyball"},fx))


class DailyTicketTests(unittest.TestCase):
    def _leg(self,eid,odds,p,ok):
        return {"event_id":eid,"match":"M"+eid,"family":"match_goals","team":None,"line":1.5,"odds":odds,"probability":p,"validated":ok}
    def _combo(self,legs):
        from math import prod
        price=prod(l["odds"] for l in legs); pr=prod(l["probability"] for l in legs)
        return {"legs":legs,"reference_odds":round(price,3),"model_joint_ev_independence_assumption":round(price*pr-1,4),"all_evidence_validated":all(l["validated"] for l in legs)}
    def test_tiers(self):
        from simple_combinations import _pick_daily_ticket
        good=self._combo([self._leg("1",1.4,.85,True),self._leg("2",1.45,.85,True)])
        weak=self._combo([self._leg("3",1.4,.85,True),self._leg("4",1.45,.85,False)])
        bad=self._combo([self._leg("5",1.4,.60,False),self._leg("6",1.45,.60,False)])
        self.assertEqual(_pick_daily_ticket([good,weak],[good])["tier"],"VALIDATED")
        t=_pick_daily_ticket([weak,bad],[]); self.assertEqual(t["tier"],"BEST_EFFORT_UNVALIDATED"); self.assertEqual(t["combination"]["legs"][0]["event_id"],"3")
        self.assertEqual(t["combination"]["status"],"BEST_EFFORT_UNVALIDATED")
        self.assertEqual(_pick_daily_ticket([bad],[])["tier"],"NO_TICKET")   # negative EV: honest day off
        self.assertEqual(_pick_daily_ticket([],[])["tier"],"NO_TICKET")
