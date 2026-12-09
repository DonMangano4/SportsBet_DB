"""Modèle volley : classement Elo sur les sets + loi du match en 5 sets.

Un seul classement par équipe donne la probabilité de chaque score (3-0, 3-1, 3-2, 2-3, 1-3, 0-3),
donc des prix cohérents pour : vainqueur, handicap de sets ±1,5, nombre total de sets, score exact.
Aucune dépendance externe (stdlib). Le modèle n'est utilisable pour un pari qu'après backtest
(voir scripts/volley_backtest.py) puis comparaison aux cotes du marché.
"""
from __future__ import annotations

import math

SET5_SHRINK = 0.85   # le 5e set (15 points) est plus aléatoire : on rapproche sa probabilité de 50 %


def set_probability(rating_a: float, rating_b: float, home_advantage: float = 0.0) -> float:
    """Probabilité que A gagne un set (A reçoit `home_advantage` points Elo s'il joue à domicile)."""
    return 1.0 / (1.0 + 10 ** (-(rating_a + home_advantage - rating_b) / 400.0))


def score_distribution(p: float, shrink: float = SET5_SHRINK) -> dict[str, float]:
    """Loi des scores en sets du point de vue de A, sets 1-4 iid(p), set 5 rapproché de 50 %."""
    p5 = 0.5 + shrink * (p - 0.5)
    q = 1.0 - p
    return {
        "3-0": p ** 3, "3-1": 3 * p ** 3 * q, "3-2": 6 * p ** 2 * q ** 2 * p5,
        "2-3": 6 * p ** 2 * q ** 2 * (1 - p5), "1-3": 3 * q ** 3 * p, "0-3": q ** 3,
    }


def markets(p: float, shrink: float = SET5_SHRINK) -> dict[str, float]:
    """Probabilités des marchés usuels du point de vue de A."""
    d = score_distribution(p, shrink)
    return {
        "win": d["3-0"] + d["3-1"] + d["3-2"],
        "minus_1_5": d["3-0"] + d["3-1"],            # A gagne avec au moins 2 sets d'écart
        "plus_1_5": 1.0 - d["0-3"] - d["1-3"],       # A ne perd pas avec 2 sets d'écart ou plus
        "minus_2_5": d["3-0"],
        "plus_2_5": 1.0 - d["0-3"],
        "over_3_5_sets": d["3-1"] + d["1-3"] + d["3-2"] + d["2-3"],
        "over_4_5_sets": d["3-2"] + d["2-3"],
        "exact_3-0": d["3-0"], "exact_3-1": d["3-1"], "exact_3-2": d["3-2"],
    }


class Elo:
    """Classement par équipe ; mis à jour match après match (parcours chronologique obligatoire)."""

    def __init__(self, k: float = 24.0, home_advantage: float = 35.0, season_shrink: float = 0.25):
        self.k, self.h, self.season_shrink = k, home_advantage, season_shrink
        self.rating: dict[str, float] = {}
        self.games: dict[str, int] = {}

    def get(self, team: str) -> float:
        return self.rating.get(team, 1500.0)

    def predict_set(self, home: str, away: str) -> float:
        return set_probability(self.get(home), self.get(away), self.h)

    def update(self, home: str, away: str, home_sets: int, away_sets: int) -> None:
        total = home_sets + away_sets
        if total <= 0:
            return
        delta = self.k * (home_sets / total - self.predict_set(home, away))
        self.rating[home] = self.get(home) + delta
        self.rating[away] = self.get(away) - delta
        self.games[home] = self.games.get(home, 0) + 1
        self.games[away] = self.games.get(away, 0) + 1

    def new_season(self) -> None:
        """Retour partiel vers la moyenne : les effectifs changent d'une saison à l'autre."""
        for team, value in self.rating.items():
            self.rating[team] = 1500.0 + (1.0 - self.season_shrink) * (value - 1500.0)


def find_team(elo: "Elo", key: str):
    """Retrouve une équipe du classement par clé exacte, sinon par inclusion (nom sponsorisé / abrégé), si unique."""
    if key in elo.games:
        return key
    if len(key) < 5:
        return None
    candidates = [k for k in elo.games if len(k) >= 5 and (key in k or k in key)]
    return candidates[0] if len(candidates) == 1 else None


def brier(pairs: list[tuple[float, int]]) -> float:
    return sum((p - y) ** 2 for p, y in pairs) / len(pairs) if pairs else float("nan")


def log_loss(pairs: list[tuple[float, int]]) -> float:
    eps = 1e-6
    return -sum(math.log(min(max(p if y else 1 - p, eps), 1 - eps)) for p, y in pairs) / len(pairs) if pairs else float("nan")
