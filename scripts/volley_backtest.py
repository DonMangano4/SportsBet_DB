"""Backtest walk-forward du modèle volley sur l'historique officiel LVF (Italie, femmes, plusieurs saisons).

Pour chaque match : prédiction AVANT le match avec les classements du moment, puis mise à jour.
Compare à (a) la fréquence moyenne du marché cible (base naïve) et (b) la formule actuellement utilisée
par le scan (forme sur 10 matchs, identique pour ±1,5). Sortie : JSON lisible dans les logs.
"""
from __future__ import annotations

import json
import math
import sys
from collections import defaultdict, deque
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from volley_model import Elo, markets, brier, log_loss  # noqa: E402

TARGETS = ("win", "minus_1_5", "plus_1_5")


def outcomes(own: int, other: int) -> dict[str, int]:
    return {"win": int(own > other), "minus_1_5": int(own - other >= 2), "plus_1_5": int(own - other > -2)}


def scan_formula(history: dict, home: str, away: str):
    """Formule actuelle du scan : delta de forme (10 matchs) -> probabilité identique pour −1,5 et +1,5."""
    def diff(team):
        games = history[team]
        return sum(f - a for f, a in games) / len(games) if games else None
    hd, ad = diff(home), diff(away)
    if hd is None or ad is None:
        return None
    base = 1 / (1 + math.exp(-0.42 * (hd - ad)))
    return 0.5 + 0.65 * (base - 0.5)


def run(events: list[dict], k: float, h: float, test_from: str | None = None, min_games: int = 5):
    events = sorted(events, key=lambda e: e["time"])
    elo = Elo(k=k, home_advantage=h)
    form = defaultdict(lambda: deque(maxlen=10))
    freq = defaultdict(lambda: [0, 0])  # (side, target) -> [succès, total] (fréquence naïve, expanding)
    rows = {t: {"elo": [], "naive": [], "scan": []} for t in TARGETS}
    season = None
    for e in events:
        when = e["time"]
        s = int(when[:4]) if int(when[5:7]) >= 7 else int(when[:4]) - 1
        if season is not None and s != season:
            elo.new_season()
        season = s
        home, away = e["home"], e["away"]
        hs, as_ = e["hs"], e["as"]
        evaluate = (test_from is None or when >= test_from) and elo.games.get(home, 0) >= min_games and elo.games.get(away, 0) >= min_games
        if evaluate:
            p_home = elo.predict_set(home, away)
            m_home, m_away = markets(p_home), markets(1 - p_home)
            scan_p = scan_formula(form, home, away)
            for side, m, own, other in (("home", m_home, hs, as_), ("away", m_away, as_, hs)):
                out = outcomes(own, other)
                for t in TARGETS:
                    succ, tot = freq[(side, t)]
                    rows[t]["elo"].append((m[t], out[t]))
                    rows[t]["naive"].append(((succ + 1) / (tot + 2), out[t]))
                    if scan_p is not None:
                        pp = scan_p if side == "home" else 1 - scan_p
                        rows[t]["scan"].append((pp, out[t]))
        for side, own, other in (("home", hs, as_), ("away", as_, hs)):
            out = outcomes(own, other)
            for t in TARGETS:
                freq[(side, t)][0] += out[t]; freq[(side, t)][1] += 1
        elo.update(home, away, hs, as_)
        form[home].append((hs, as_)); form[away].append((as_, hs))
    return rows


def summary(rows):
    out = {}
    for t, series in rows.items():
        out[t] = {name: {"n": len(v), "brier": round(brier(v), 4), "log_loss": round(log_loss(v), 4)} for name, v in series.items() if v}
    return out


def calibration(pairs, bins=8):
    buckets = defaultdict(list)
    for p, y in pairs:
        buckets[min(int(p * bins), bins - 1)].append((p, y))
    return [{"predit": round(sum(p for p, _ in v) / len(v), 3), "observe": round(sum(y for _, y in v) / len(v), 3), "n": len(v)} for _, v in sorted(buckets.items())]


def main():
    from volleyball_history import collect_history, TZ
    history, sources = collect_history(datetime.now(TZ))
    events = [e for e in history if e.get("gender") == "women" and isinstance(e.get("hs"), int) and isinstance(e.get("as"), int)]
    print("matchs", len(events), "sources", sum(1 for s in sources if s.get("results")))
    if len(events) < 300:
        print("Historique insuffisant pour un backtest fiable."); return
    events.sort(key=lambda e: e["time"])
    cut = events[int(len(events) * 0.6)]["time"]       # réglage des paramètres sur les 60 % les plus anciens
    test_from = events[int(len(events) * 0.75)]["time"]  # test final sur les 25 % les plus récents
    best = None
    for k in (12, 18, 24, 32, 48):
        for h in (0, 20, 35, 50, 70):
            rows = run([e for e in events if e["time"] < cut], k, h, test_from=None)
            score = sum(brier(rows[t]["elo"]) for t in TARGETS)
            if best is None or score < best[0]:
                best = (score, k, h)
    _, k, h = best
    print("paramètres retenus (période de réglage) : K =", k, " avantage domicile =", h)
    rows = run(events, k, h, test_from=test_from)
    print("TEST (jamais utilisé pour régler) à partir de", test_from[:10])
    print(json.dumps(summary(rows), indent=1))
    for t in ("minus_1_5", "plus_1_5", "win"):
        print("calibration Elo", t, json.dumps(calibration(rows[t]["elo"])))
    print("calibration formule actuelle du scan, +1,5 :", json.dumps(calibration(rows["plus_1_5"]["scan"])))
    print("calibration formule actuelle du scan, -1,5 :", json.dumps(calibration(rows["minus_1_5"]["scan"])))
    # Autres championnats (saison en cours seulement : peu de matchs, résultat indicatif).
    from volley_sources import collect_extra
    extra, extra_sources = collect_extra(datetime.now(TZ))
    print("SOURCES EXTRA", json.dumps(extra_sources, ensure_ascii=False))
    by = defaultdict(list)
    for e in extra:
        by[e["league"]].append(e)
    for league, evs in sorted(by.items()):
        evs.sort(key=lambda e: e["time"])
        if len(evs) < 40:
            print("LIGUE", league, "matchs", len(evs), "=> trop peu pour un test"); continue
        half = evs[len(evs) // 2]["time"]
        res = run(evs, 48, 35, test_from=half, min_games=3)
        print("LIGUE", league, "matchs", len(evs), "test à partir de", half[:10], json.dumps(summary(res)))


if __name__ == "__main__":
    main()
