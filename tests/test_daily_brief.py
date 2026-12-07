import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from daily_brief import build_daily_brief, render_daily_brief

def ev(home,away,hs,as_,yh=None,ya=None): return {"home":home,"away":away,"hs":hs,"as":as_,"home_yellow":yh,"away_yellow":ya}
HOME=[ev("Alpha","X",2,0,2,1) for _ in range(8)]+[ev("Y","Alpha",1,1,1,1) for _ in range(2)]   # Alpha: 2+ buts 8/10
AWAY=[ev("Beta","Z",0,2,3,2) for _ in range(6)]+[ev("W","Beta",1,1,2,2) for _ in range(4)]     # Beta encaisse 2+ : 6/10
FX={"sport":"football","event_id":"1","home":"Alpha","away":"Beta","eligibility":"PREMATCH","last10_home":HOME,"last10_away":AWAY,
    "referee":{"status":"CONFIRMED","name":"M. Arbitre"}}
VOL={"sport":"volleyball","event_id":"2","home":"V1","away":"V2","eligibility":"PREMATCH","last10_home":[{}]*10,"last10_away":[{}]*10,
     "volley_handicap_profiles":{"home_form":{"sample_size":10,"minus_1_5_covers":7,"plus_1_5_covers":9},"away_form":{"sample_size":10,"minus_1_5_covers":3,"plus_1_5_covers":6}}}
STARTED={**FX,"event_id":"3","eligibility":"ALREADY_STARTED"}
def cand(**kw):
    base={"sport":"football","event_id":"1","match":"Alpha - Beta","ref":1.40,"model_probability":.85,"market_prob_devig":.72,"edge":.13,"ev":.19,"context_confidence":.8,"status":"BET"}
    return base|kw

class BriefTests(unittest.TestCase):
    def test_counts_and_facts(self):
        c=[cand(family="team_goals",team="Alpha",side="over",line=1.5),
           cand(family="match_cards",team=None,side="over",line=3.5,ref=1.8),
           cand(sport="volleyball",event_id="2",match="V1 - V2",family="set_handicap",team="V1",side="home",line=-1.5,ref=1.5)]
        b=build_daily_brief(c,[FX,VOL,STARTED],"2026-12-08")
        self.assertEqual(b["counts"],{"football":1,"volleyball":1})
        goal=b["sections"]["team_over_1_5"]["top"][0]
        self.assertIn("Alpha a marqué 2+ but(s) dans 8/10",goal["facts"][0])
        self.assertIn("Beta a encaissé 2+ but(s) dans 6/10",goal["facts"][1])
        self.assertTrue(goal["validated"])
        cards=b["sections"]["cards"]["top"][0]["facts"]
        self.assertTrue(any("M. Arbitre" in f for f in cards)); self.assertTrue(any("jaunes/match" in f for f in cards))
        vol=b["sections"]["volley_set_handicap"]["top"][0]
        self.assertIn("handicap -1.5 couvert dans 7/10",vol["facts"][0])
        self.assertIn("V2 : a perdu par 2 sets d'écart ou plus dans 4/10",vol["facts"][1])
    def test_choice_only_among_validated(self):
        weak=cand(family="team_goals",team="Alpha",side="over",line=1.5,edge=.01,ev=.01)
        b=build_daily_brief([weak],[FX],"d"); self.assertIsNone(b["choice_of_the_day"])
        self.assertIn("aucun candidat ne passe",render_daily_brief(b))
        good=cand(family="team_goals",team="Alpha",side="over",line=1.5)
        b=build_daily_brief([weak,good],[FX],"d"); self.assertTrue(b["choice_of_the_day"]["validated"])
        self.assertIn("CHOIX DU JOUR (validé)",render_daily_brief(b))
    def test_started_and_unknown_matches_ignored(self):
        b=build_daily_brief([cand(event_id="3",family="team_goals",team="Alpha",side="over",line=1.5),cand(event_id="99",family="team_goals",team="Alpha",side="over",line=1.5)],[FX,STARTED],"d")
        self.assertEqual(b["sections"]["team_over_1_5"]["total"],0)


class ValueByMatchTests(unittest.TestCase):
    def test_best_three_per_match_with_flags(self):
        fx=dict(FX,odds_rows=[{}]*40)
        c=[cand(family="team_goals",team="Alpha",side="over",line=1.5,ev=.19,edge=.13,books=2),
           cand(family="team_goals",team="Beta",side="over",line=.5,ev=.60,edge=.32,books=1,ref=1.73),
           cand(family="match_goals",team=None,side="over",line=1.5,ev=-.05,edge=-.02,books=2),
           cand(family="team_goals",team="Beta",side="over",line=1.5,ev=.02,edge=.02,books=2),
           cand(family="team_goals",team="Alpha",side="over",line=.5,ev=None,edge=None)]
        b=build_daily_brief(c,[fx],"d"); e=b["value_by_match"][0]
        self.assertEqual((e["odds_read"],e["candidates"],e["modelled_count"]),(40,5,4))
        self.assertEqual([r["label"] for r in e["best"]],["Beta +0,5 buts","Alpha +1,5 buts","Beta +1,5 buts"])
        self.assertTrue(e["best"][0]["suspect"]); self.assertFalse(e["best"][1]["suspect"])
        text=render_daily_brief(b)
        self.assertIn("écart > 20 pts",text); self.assertIn("source unique",text); self.assertIn("MEILLEURE VALEUR PAR MATCH",text)
