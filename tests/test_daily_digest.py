import sys,unittest
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from daily_digest import build_digest, render_digest, leg_solidity, tier

NOW=datetime(2026,12,9,9,30,tzinfo=ZoneInfo("Europe/Brussels"))
def ev(home,away,hs,as_): return {"home":home,"away":away,"hs":hs,"as":as_}
def fx(i,home,away,hit=8):
    h=[ev(home,"X",2,0) for _ in range(hit)]+[ev("Y",home,0,0) for _ in range(10-hit)]
    a=[ev(away,"Z",0,2) for _ in range(hit)]+[ev("W",away,0,0) for _ in range(10-hit)]
    return {"sport":"football","event_id":str(i),"home":home,"away":away,"eligibility":"PREMATCH","last10_home":h,"last10_away":a,
            "commence_time":"2026-12-09T20:00:00Z"}
def cand(i,home,odds=1.35,model=.80,market=.74,**kw):
    base={"sport":"football","event_id":str(i),"match":f"{home} - B{i}","family":"team_goals","team":home,"side":"over","line":1.5,"ref":odds,
          "model_probability":model,"market_prob_devig":market,"edge":None if model is None else model-market,"ev":None if model is None else model*odds-1,"context_confidence":.8,"status":"BET","books":2,"A_source":"A1 Football-Data"}
    return base|kw

class DigestTests(unittest.TestCase):
    def setUp(self):
        self.fixtures=[fx(i,f"T{i}",f"B{i}") for i in range(1,5)]
        self.cands=[cand(1,"T1",1.30),cand(2,"T2",1.35),cand(3,"T3",1.40),cand(4,"T4",1.28)]
    def test_legs_scored_and_one_per_match(self):
        d=build_digest(self.cands+[cand(1,"T1",1.45,model=.6,market=.6)],self.fixtures,"d",NOW)
        self.assertEqual(len(d["legs"]),4)
        self.assertEqual(len({l["event_id"] for l in d["legs"]}),4)
        self.assertTrue(all(0<=l["score"]<=100 for l in d["legs"]))
    def test_combos_respect_odds_range_and_max_three_legs(self):
        d=build_digest(self.cands,self.fixtures,"d",NOW)
        self.assertTrue(d["combos"])
        for c in d["combos"]:
            self.assertTrue(2.00<=c["odds"]<=2.60); self.assertLessEqual(len(c["legs"]),3)
            self.assertEqual(len({l["event_id"] for l in c["legs"]}),len(c["legs"]))
    def test_suspect_edge_capped_and_flagged(self):
        sol=leg_solidity(cand(1,"T1",model=.95,market=.60),self.fixtures[0])
        self.assertTrue(sol["suspect"]); self.assertLessEqual(sol["score"],45)
    def test_odds_outside_window_and_started_ignored(self):
        d=build_digest([cand(1,"T1",1.10),cand(2,"T2",1.80)],self.fixtures,"d",NOW)
        self.assertEqual(d["legs"],[])
        self.assertIn("Jour sans",render_digest(d))
        late=datetime(2026,12,9,22,0,tzinfo=ZoneInfo("Europe/Brussels"))
        self.assertEqual(build_digest(self.cands,self.fixtures,"d",late)["legs"],[])
    def test_no_model_probability_means_not_analysed(self):
        d=build_digest([cand(1,"T1",model=None)],self.fixtures,"d",NOW)
        self.assertEqual(d["legs"],[])
    def test_render_labels_validation(self):
        text=render_digest(build_digest(self.cands,self.fixtures,"2026-12-09",NOW))
        self.assertIn("Les jambes du jour",text); self.assertIn("Combinés possibles",text)
        self.assertIn("maillon faible",text)
    def test_tiers(self):
        self.assertTrue(tier(80).startswith("🟢")); self.assertTrue(tier(60).startswith("🟡")); self.assertTrue(tier(30).startswith("🔴"))

if __name__=="__main__": unittest.main()
