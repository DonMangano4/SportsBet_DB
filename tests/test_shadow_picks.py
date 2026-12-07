import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from shadow_picks import build_shadow_payload, pick_key, MAX_CANDIDATES_PER_DAY


def short(**over):
    base = {"event_id": "7", "sport": "football", "match": "Ajax - PSV", "league": "Eredivisie",
            "kickoff": "2026-12-03T19:45:00+01:00", "family": "team_goals", "team": "Ajax", "side": "Over",
            "line": 0.5, "raw_propline_odds": 1.33, "model_probability": 0.80, "market_probability": 0.74}
    base.update(over)
    return base


def cand(**over):
    base = {"sport": "football", "league": "Eredivisie", "event_id": "9", "match": "Feyenoord - AZ",
            "family": "match_goals", "side": "Over", "line": 1.5, "ref": 1.30, "model_probability": 0.82,
            "market_prob_devig": 0.76, "status": "BET"}
    base.update(over)
    return base


class ShadowPicksTests(unittest.TestCase):
    def test_shortlist_pick_is_exported_with_labels_matching_the_stats_module(self):
        payload = build_shadow_payload({"selections": [short()]}, [], [], "2026-12-03")
        pick = payload["picks"][0]
        self.assertEqual((pick["marketType"], pick["direction"], pick["line"]), ("Buts équipe", "Plus de", 0.5))
        self.assertEqual(pick["selectionLabel"], "Ajax — Plus de 0.5 buts")
        self.assertEqual((pick["odds"], pick["modelProbability"], pick["marketProbability"]), (1.33, 0.80, 0.74))
        self.assertEqual(pick["source"], "shortlist")
        self.assertEqual(pick["pickKey"], pick_key("2026-12-03", "football", "7", "team_goals", "Ajax", "Over", 0.5))

    def test_scan_candidates_added_but_shortlist_wins_duplicates(self):
        duplicate = cand(event_id="7", family="team_goals", team="Ajax", line=0.5, ref=1.35)
        fixtures = [{"sport": "football", "event_id": "9", "commence_time": "2026-12-03T21:00:00+01:00"}]
        payload = build_shadow_payload({"selections": [short()]}, [cand(), duplicate], fixtures, "2026-12-03")
        self.assertEqual(len(payload["picks"]), 2)
        by_event = {p["eventId"]: p for p in payload["picks"]}
        self.assertEqual(by_event["7"]["source"], "shortlist")
        self.assertEqual(by_event["7"]["odds"], 1.33)          # shortlist price kept
        self.assertEqual(by_event["9"]["source"], "scan")
        self.assertEqual(by_event["9"]["kickoff"], "2026-12-03T21:00:00+01:00")

    def test_unusable_rows_are_skipped_not_crashing(self):
        bad = [cand(status="NO_BET"), cand(status="WATCH", model_probability=None), cand(line="x"),
               cand(ref=None), cand(ref=1.0), cand(family="player_props"), cand(model_probability=float("nan"))]
        self.assertEqual(build_shadow_payload({"selections": []}, bad, [], "2026-12-03")["picks"], [])
        self.assertEqual(build_shadow_payload(None, None, None, "2026-12-03")["picks"], [])

    def test_daily_candidate_cap_and_json_serialisable(self):
        many = [cand(event_id=str(i)) for i in range(MAX_CANDIDATES_PER_DAY + 25)]
        payload = build_shadow_payload({"selections": []}, many, [], "2026-12-03")
        self.assertEqual(len(payload["picks"]), MAX_CANDIDATES_PER_DAY)
        json.dumps(payload, ensure_ascii=False)

    def test_handicap_uses_pour_direction_and_signed_label(self):
        c = cand(sport="volleyball", family="set_handicap", team="Lube", side="Home", line=-1.5, ref=1.5)
        pick = build_shadow_payload({"selections": []}, [c], [], "2026-12-03")["picks"][0]
        self.assertEqual((pick["marketType"], pick["direction"]), ("Handicap sets", "Pour"))
        self.assertEqual(pick["selectionLabel"], "Lube — handicap sets -1.5")

if __name__ == "__main__":
    unittest.main()
