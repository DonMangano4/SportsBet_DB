"""Résultats volley officiels gratuits (sets) : France (LNV, XML), Pologne (ligue polonaise, HTML).

Chaque événement : {league, gender, time (ISO, Europe/Brussels), home, away, hs, as, sets (points par set), source}.
Seuls les matchs terminés (3 sets gagnants) sont retournés.
"""
from __future__ import annotations

import html as htmllib
import re
import xml.etree.ElementTree as ET
from datetime import datetime
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Europe/Brussels")
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36", "Accept-Language": "en,fr;q=0.8"}
LNV = {"LAM": "men", "LAF": "women", "LBM": "men"}


def _valid(hs: int, as_: int) -> bool:
    return max(hs, as_) == 3 and min(hs, as_) in (0, 1, 2)


def parse_lnv_xml(text: str, code: str) -> list[dict]:
    out = []
    root = ET.fromstring(text.strip())
    for match in root.iter("Match"):
        get = lambda tag: (match.findtext(tag) or "").strip()
        score = re.fullmatch(r"(\d)-(\d)", get("Score"))
        if not score:
            continue
        hs, as_ = int(score[1]), int(score[2])
        if not _valid(hs, as_):
            continue
        try:
            when = datetime.strptime(f"{get('Date')} {get('Heure') or '00:00:00'}", "%d-%m-%Y %H:%M:%S").replace(tzinfo=TZ)
        except ValueError:
            continue
        sets = [get(f"Set{i}") for i in range(1, 6)]
        out.append({"league": f"LNV_{code}", "gender": LNV.get(code, "men"), "time": when.isoformat(), "home": get("EquipeDomicile"), "away": get("EquipeExterieur"),
                    "hs": hs, "as": as_, "sets": [s for s in sets if s and s != "0-0"], "source": "LNV XML"})
    return out


_BODY = re.compile(r'class="gamesbox-body">(.*?)(?=class="gamesbox-body">|$)', re.S)
_DATE = re.compile(r"(\d{1,2})\.(\d{1,2})\.(\d{4}),\s*(\d{1,2}):(\d{2})")


def parse_pl_html(text: str) -> list[dict]:
    """Page « Mecze » de la ligue polonaise : chaque bloc donne deux équipes et les sets gagnés (setsTeamA / setsTeamB)."""
    dates = [(m.start(), m) for m in _DATE.finditer(text)]
    out = []
    for block in _BODY.finditer(text):
        body = block.group(1)
        names = re.findall(r'<div class="name notranslate">(.*?)</div>', body, re.S)
        a = re.search(r'data-synced-games-content="setsTeamA"[^>]*>\s*(\d)\s*<', body)
        b = re.search(r'data-synced-games-content="setsTeamB"[^>]*>\s*(\d)\s*<', body)
        if len(names) < 2 or not a or not b:
            continue
        hs, as_ = int(a[1]), int(b[1])
        if not _valid(hs, as_):
            continue
        before = [m for pos, m in dates if pos < block.start()]
        if not before:
            continue
        d = before[-1]
        when = datetime(int(d[3]), int(d[2]), int(d[1]), int(d[4]), int(d[5]), tzinfo=TZ)
        out.append({"league": "PL", "gender": "unknown", "time": when.isoformat(), "home": htmllib.unescape(names[0]).strip(), "away": htmllib.unescape(names[1]).strip(),
                    "hs": hs, "as": as_, "sets": [], "source": "Polish league site"})
    return out


def _fetch(url: str, timeout: int = 30) -> str:
    with urlopen(Request(url, headers=UA), timeout=timeout) as response:
        return response.read(8_000_000).decode("utf-8", "replace")


def collect_extra(now: datetime | None = None) -> tuple[list[dict], list[dict]]:
    """France + Pologne. Ne lève jamais : chaque source renvoie son état dans `sources`."""
    now = now or datetime.now(TZ)
    events, sources = [], []
    for code in LNV:
        url = f"https://www.lnv.fr/xml/calendrier-{code}.xml"
        try:
            found = parse_lnv_xml(_fetch(url), code)
            sources.append({"name": f"LNV {code}", "url": url, "status": "PARSED" if found else "NO_RESULTS", "results": len(found)})
            events += found
        except Exception as error:
            sources.append({"name": f"LNV {code}", "url": url, "status": "UNAVAILABLE", "error": str(error)[:200], "results": 0})
    # Pologne : la page affiche une journée à la fois ; on parcourt les journées (tours) listées par la page elle-même.
    base = "https://www.tauronliga.pl"
    try:
        first = _fetch(base + "/games/nocookies/1.html")
        tours = sorted(set(re.findall(r'href="(/games/tour/\d+/nocookies/1\.html)"', first)), key=lambda p: int(re.search(r"/tour/(\d+)/", p)[1]))
        found = parse_pl_html(first)
        for path in tours[:60]:
            try:
                found += parse_pl_html(_fetch(base + path))
            except Exception:
                continue
        unique = {(e["time"], e["home"], e["away"]): e for e in found}
        found = [e for e in unique.values() if datetime.fromisoformat(e["time"]) < now]
        sources.append({"name": "Pologne", "url": base, "status": "PARSED" if found else "NO_RESULTS", "results": len(found), "tours": len(tours)})
        events += found
    except Exception as error:
        sources.append({"name": "Pologne", "url": base, "status": "UNAVAILABLE", "error": str(error)[:200], "results": 0})
    return events, sources
