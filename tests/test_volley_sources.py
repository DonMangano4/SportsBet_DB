import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import volley_sources as vs

XML = """<?xml version="1.0" ?><Calendrier><Competition CodeCompetition="LAM"><Journee NumJournee="J01">
<Match><CodeMatch>D1M001</CodeMatch><EquipeDomicile>Toulouse</EquipeDomicile><EquipeExterieur>Sète</EquipeExterieur><Date>17-10-2026</Date><Heure>18:00:00</Heure><Score>3-1</Score><Set1>25-19</Set1><Set2>25-20</Set2><Set3>21-25</Set3><Set4>25-15</Set4><Set5>0-0</Set5></Match>
<Match><CodeMatch>D1M002</CodeMatch><EquipeDomicile>Alterna SPVB</EquipeDomicile><EquipeExterieur>AS Cannes</EquipeExterieur><Date>17-10-2026</Date><Heure>18:30:00</Heure><Score>2-3</Score><Set5>14-16</Set5></Match>
<Match><CodeMatch>D1M900</CodeMatch><EquipeDomicile>A</EquipeDomicile><EquipeExterieur>B</EquipeExterieur><Date>30-12-2026</Date><Heure>20:00:00</Heure><Score></Score></Match>
</Journee></Competition></Calendrier>"""

PL = """<section><div class="game-box"><div class="game-date"><span>16.10.2026, 17:30</span><span class="game-stage">Faza Zasadnicza</span></div>
<div class="notranslate game-team left gs" data-x="1"> GKS Katowice </div>
<div class="game-result notranslate"><span class="game-score win" data-synced-games-content="setsTeamA" data-synced-games-content-default="···">3</span><span class="doubledot">:</span>
<span class="game-score lost" data-synced-games-content="setsTeamB" data-synced-games-content-default="···">0</span></div>
<div class="notranslate game-team right gs" data-x="2"> Aluron CMC Warta Zawiercie </div></div></section>
<section><div class="game-box"><div class="game-date"><span>17.10.2026, 15:00</span></div>
<div class="notranslate game-team left gs"> A &amp; B </div>
<span data-synced-games-content="setsTeamA" data-synced-games-content-default="···">···</span><span data-synced-games-content="setsTeamB" data-synced-games-content-default="···">···</span>
<div class="notranslate game-team right gs"> C </div></div></section>"""


class Sources(unittest.TestCase):
    def test_lnv(self):
        ev = vs.parse_lnv_xml(XML, "LAM")
        self.assertEqual(len(ev), 2)  # le match sans score est ignoré
        self.assertEqual((ev[0]["home"], ev[0]["hs"], ev[0]["as"], ev[0]["league"]), ("Toulouse", 3, 1, "LNV_LAM"))
        self.assertEqual(ev[0]["sets"], ["25-19", "25-20", "21-25", "25-15"])
        self.assertEqual((ev[1]["hs"], ev[1]["as"]), (2, 3))
        self.assertTrue(ev[0]["time"].startswith("2026-10-17T18:00"))

    def test_pl(self):
        ev = vs.parse_pl_html(PL)
        self.assertEqual(len(ev), 1)  # le match non joué (···) est ignoré
        self.assertEqual((ev[0]["home"], ev[0]["away"], ev[0]["hs"], ev[0]["as"]), ("GKS Katowice", "Aluron CMC Warta Zawiercie", 3, 0))
        self.assertTrue(ev[0]["time"].startswith("2026-10-16T17:30"))


if __name__ == "__main__":
    unittest.main()
