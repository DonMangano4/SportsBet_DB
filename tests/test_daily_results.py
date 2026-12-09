import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import daily_results as dr


def game(home, away, hs, as_, completed=True):
    return {"id": "x", "league": "t", "home": home, "away": away, "hs": hs, "as": as_, "completed": completed}


class DailyResults(unittest.TestCase):
    def test_triple_du_08_12(self):
        games = [game("SSC Napoli", "Club Brugge KV", 2, 1), game("Millwall", "Sheffield United", 2, 2), game("West Ham United", "Middlesbrough", 0, 2)]
        legs = [
            {"event_name": "Napoli – Club Brugge", "market_type": "Buts équipe", "direction": "Plus de", "line": 0.5, "selection_label": "Club Brugge +0,5 but"},
            {"event_name": "Millwall – Sheffield United", "market_type": "Buts match", "direction": "Plus de", "line": 1.5, "selection_label": "Plus de 1,5 but"},
            {"event_name": "West Ham – Middlesbrough", "market_type": "Buts équipe", "direction": "Plus de", "line": 0.5, "selection_label": "Middlesbrough +0,5 but"},
        ]
        out = [dr.evaluate(l, dr.find_game(games, l["event_name"])) for l in legs]
        self.assertEqual([o[0] for o in out], ["won", "won", "won"])
        self.assertEqual(out[0][1], "1-2")  # score de l'équipe choisie en premier
        self.assertEqual(out[2][1], "2-0")

    def test_perdu_et_under(self):
        g = game("Inter Milan", "Udinese", 5, 3)
        leg = {"event_name": "Inter Milan – Udinese", "market_type": "Buts équipe", "direction": "Moins de", "line": 3.5, "selection_label": "Inter Milan moins de 3,5 buts"}
        self.assertEqual(dr.evaluate(leg, g)[0], "lost")

    def test_non_termine_ou_non_lisible(self):
        self.assertIsNone(dr.find_game([game("A", "B", 0, 0, completed=False)], "A – B"))
        self.assertIsNone(dr.evaluate({"market_type": "Cartons équipe", "line": 2.5, "selection_label": "x"}, game("A", "B", 1, 1)))

    def test_equipes_differentes_ne_matchent_pas(self):
        self.assertFalse(dr.team_match("Real Madrid", "Real Sociedad"))
        self.assertTrue(dr.team_match("Club Brugge", "Club Brugge KV"))

    def test_rapport(self):
        txt = dr.build_report("08/12/2026", {"Combiné A2": {"date": "2026-12-08", "off": True, "legs": [{"label": "X", "status": "won", "detail": "A 1-0 B"}]}}, {"won": 3, "lost": 1}, [], 0)
        self.assertIn("Ticket GAGNÉ", txt)
        self.assertIn("3/4", txt)


if __name__ == "__main__":
    unittest.main()
