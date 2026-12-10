"""API-Sports (football v3 + volley v1) : liste du jour et résultats. Plan gratuit : 100 requêtes/jour par API.

Secret : APISPORTS_KEY. Sans clé ou en cas d'erreur, toutes les fonctions renvoient [] (repli propre, jamais d'exception).
Budget : 1 requête par sport et par date.
"""
from __future__ import annotations

import json
import os
import time
import urllib.parse
import urllib.request

FOOT = "https://v3.football.api-sports.io/fixtures"
VOLLEY = "https://v1.volleyball.api-sports.io/games"
FOOT_DONE = {"FT", "AET", "PEN"}
VOLLEY_DONE = {"FT"}
CALLS = 0
MAX_CALLS = int(os.environ.get("APISPORTS_MAX_CALLS", "60"))   # par exécution ; le plan gratuit donne 100/jour et 10/minute
MIN_GAP = 6.5        # secondes entre deux requêtes (10 par minute au maximum)
_last_call = 0.0
FAILED: set[tuple[str, str]] = set()   # (sport, date) dont la liste n'a pas pu être lue


def budget_left(reserve: int = 0) -> bool:
    return CALLS + reserve < MAX_CALLS


def _get(url: str, params: dict, key: str, _retry: bool = True):
    """Une requête, espacée de MIN_GAP s. Limite par minute atteinte : une seule nouvelle tentative après 62 s."""
    global CALLS, _last_call
    wait = MIN_GAP - (time.monotonic() - _last_call)
    if wait > 0 and _last_call:
        time.sleep(wait)
    _last_call = time.monotonic()
    CALLS += 1
    req = urllib.request.Request(url + "?" + urllib.parse.urlencode(params), headers={"x-apisports-key": key, "User-Agent": "SportsBet_DB/apisports"})
    with urllib.request.urlopen(req, timeout=25) as r:
        data = json.load(r)
    errors = data.get("errors")
    if errors:
        if _retry and "rateLimit" in str(errors):
            time.sleep(62)
            return _get(url, params, key, _retry=False)
        raise RuntimeError(str(errors)[:160])
    return data.get("response") or []


def _int(v):
    return v if isinstance(v, int) and not isinstance(v, bool) else None


def parse_football(item: dict) -> dict | None:
    """Score à 90 minutes (score.fulltime) quand il existe : les paris de buts ne comptent pas la prolongation."""
    fx, teams, goals = item.get("fixture") or {}, item.get("teams") or {}, item.get("goals") or {}
    short = (fx.get("status") or {}).get("short")
    full = (item.get("score") or {}).get("fulltime") or {}
    hs, as_ = _int(full.get("home")), _int(full.get("away"))
    if hs is None or as_ is None:
        hs, as_ = _int(goals.get("home")), _int(goals.get("away"))
    return {"id": f"aps-f:{fx.get('id')}", "sport": "football", "league": (item.get("league") or {}).get("name") or "", "country": (item.get("league") or {}).get("country") or "",
            "home": (teams.get("home") or {}).get("name") or "", "away": (teams.get("away") or {}).get("name") or "",
            "time": fx.get("date"), "status": short, "completed": short in FOOT_DONE and hs is not None, "hs": hs, "as": as_}


def parse_volley(item: dict) -> dict | None:
    teams, scores = item.get("teams") or {}, item.get("scores") or {}
    short = (item.get("status") or {}).get("short")
    hs, as_ = _int(scores.get("home")), _int(scores.get("away"))
    return {"id": f"aps-v:{item.get('id')}", "sport": "volleyball", "league": (item.get("league") or {}).get("name") or "", "country": (item.get("country") or {}).get("name") or "",
            "home": (teams.get("home") or {}).get("name") or "", "away": (teams.get("away") or {}).get("name") or "",
            "time": item.get("date"), "status": short, "completed": short in VOLLEY_DONE and hs is not None, "hs": hs, "as": as_}


def fetch(dates, sports=("football", "volleyball"), key: str | None = None) -> list[dict]:
    key = (key if key is not None else os.environ.get("APISPORTS_KEY", "")).strip()
    if not key:
        return []
    out: list[dict] = []
    for d in sorted(set(dates)):
        for sport, url, parse in (("football", FOOT, parse_football), ("volleyball", VOLLEY, parse_volley)):
            if sport not in sports:
                continue
            try:
                out += [g for g in (parse(i) for i in _get(url, {"date": d}, key)) if g]
            except Exception as error:  # noqa: BLE001
                FAILED.add((sport, d))
                print(f"api-sports {sport} {d}: {str(error)[:120]}")
    return out


def covered_sports(sports=("football", "volleyball")) -> set[str]:
    """Sports dont TOUTES les dates demandées ont été lues : seuls ceux-là servent au croisement (une liste manquante ne doit jamais faire passer un match pour « non croisé »)."""
    return {s for s in sports if not any(f[0] == s for f in FAILED)}
