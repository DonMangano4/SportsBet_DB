import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
from volley_model import Elo, markets, score_distribution, set_probability


class VolleyModel(unittest.TestCase):
    def test_loi_somme_a_un_et_symetrie(self):
        d = score_distribution(0.6)
        self.assertAlmostEqual(sum(d.values()), 1.0, places=9)
        m, n = markets(0.6), markets(0.4)
        self.assertAlmostEqual(m["win"] + n["win"], 1.0, places=9)
        self.assertAlmostEqual(m["minus_1_5"], score_distribution(0.6)["3-0"] + score_distribution(0.6)["3-1"], places=9)

    def test_handicaps_coherents(self):
        for p in (0.3, 0.5, 0.7, 0.9):
            m = markets(p)
            self.assertLessEqual(m["minus_2_5"], m["minus_1_5"])
            self.assertLessEqual(m["minus_1_5"], m["win"])
            self.assertLessEqual(m["win"], m["plus_1_5"])
        self.assertAlmostEqual(markets(0.5)["win"], 0.5, places=9)

    def test_elo_monte_et_descend(self):
        elo = Elo(k=24, home_advantage=0)
        elo.update("A", "B", 3, 0)
        self.assertGreater(elo.get("A"), 1500)
        self.assertLess(elo.get("B"), 1500)
        self.assertAlmostEqual(set_probability(1500, 1500), 0.5)

    def test_saison_rapproche_de_la_moyenne(self):
        elo = Elo(season_shrink=0.5); elo.rating = {"A": 1700.0}; elo.new_season()
        self.assertAlmostEqual(elo.get("A"), 1600.0)


if __name__ == "__main__":
    unittest.main()
