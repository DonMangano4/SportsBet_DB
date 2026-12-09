"""API-Sports (football v3 + volley v1) : liste du jour et résultats. Plan gratuit : 100 requêtes/jour par API.

Secret : APISPORTS_KEY. Sans clé ou en cas d'erreur, toutes les fonctions renvoient [] (repli propre, jamais d'exception).
Budget : 1 requête par sport et par date.
"""
from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request

FOOT = "https://v3.football.api-sports.io/fixtures"
VOLLEY = "https://v1.volleyball.api-sports.io/games"
FOOT_DONE = {"FT", "AET", "PEN"}
VOLLEY_DONE = {"FT"}
CALLS = 0


def _get(url: str, params: dict, key: str):
    global CALLS
    CALLS += 1
    req = urllib.request.Request(url + "?" + urllib.parse.urlencode(params), headers={"x-apisports-key": key, "User-Agent": "SportsBet_DB/apisports"})
    with urllib.request.urlopen(req, timeout=25) as r:
        data = json.load(r)
    if data.get("errors"):
        raise RuntimeError(str(data["errors"])[:160])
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
                print(f"api-sports {sport} {d}: {str(error)[:120]}")
    return out
