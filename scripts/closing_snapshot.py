"""Relevé des cotes de clôture : pour chaque jambe du digest qui commence dans l'heure, relit sa cote PropLine
(même méthode que le scan : 2 bookmakers max, moyenne) et l'écrit dans shadow_picks.closing_odds.

Sert à calculer le CLV (la cote du matin est-elle meilleure que celle juste avant le match ?). Au plus MAX_CALLS appels
PropLine par exécution, pour ne jamais entamer la limite quotidienne du scan."""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import urllib.request

from propline_markets import market_rows, summarize

BASE = "https://api.prop-line.com/v1"
MAX_CALLS = 25
WINDOW_MIN = 75   # une jambe est relevée si son match commence dans les 75 prochaines minutes


def get(path: str, key: str):
    req = urllib.request.Request(BASE + path, headers={"X-API-Key": key, "User-Agent": "SportsBet_DB/closing-1.0"})
    with urllib.request.urlopen(req, timeout=35) as r:
        return json.loads(r.read())


def _same(a, b) -> bool:
    return str(a or "").strip().lower() == str(b or "").strip().lower()


def find_ref_odds(payload: dict, meta: dict):
    """Cote de référence (moyenne des 2 books prioritaires) de la ligne décrite par `meta`, ou None."""
    market = meta.get("market")
    if not market:
        return None
    for row in summarize(market_rows(payload, {market})):
        if (_same(row.get("market"), market) and _same(row.get("team"), meta.get("team")) and _same(row.get("side"), meta.get("side"))
                and _same(row.get("market_description"), meta.get("market_description"))
                and str(row.get("line")) == str(meta.get("line"))):
            return row.get("ref")
    return None


def due(picks: list[dict], now: dt.datetime) -> list[dict]:
    out = []
    for p in picks:
        try:
            ko = dt.datetime.fromisoformat(str(p["kickoff"]).replace("Z", "+00:00"))
        except (KeyError, TypeError, ValueError):
            continue
        if now < ko <= now + dt.timedelta(minutes=WINDOW_MIN):
            out.append(p)
    return out


def main() -> int:
    from daily_results import d1
    key = os.environ.get("PROPLINE_KEY", "").strip()
    if not key:
        print("PROPLINE_KEY absent : relevé annulé.")
        return 0
    now = dt.datetime.now(dt.timezone.utc)
    picks = d1("SELECT id, event_id, kickoff, meta FROM shadow_picks WHERE source = 'digest' AND status = 'pending' AND closing_odds IS NULL "
               f"AND kickoff >= '{(now - dt.timedelta(minutes=1)).strftime('%Y-%m-%dT%H:%M')}' AND kickoff <= '{(now + dt.timedelta(minutes=WINDOW_MIN)).strftime('%Y-%m-%dT%H:%MZ')}'")
    picks = due(picks, now)
    if not picks:
        print("Aucune jambe à relever.")
        return 0
    by_event: dict[tuple[str, str], list[tuple[int, dict]]] = {}
    for p in picks:
        try:
            meta = json.loads(p["meta"])
        except (TypeError, ValueError):
            continue
        by_event.setdefault((meta.get("sk"), p.get("event_id") or meta.get("event_id")), []).append((p["id"], meta))
    updates, calls = [], 0
    for (sk, event_id), items in by_event.items():
        if not sk or not event_id or calls >= MAX_CALLS:
            continue
        markets = sorted({m.get("market") for _, m in items if m.get("market")})
        try:
            calls += 1
            payload = get(f"/sports/{sk}/events/{event_id}/odds?markets={','.join(markets)}", key)
        except Exception as ex:  # noqa: BLE001
            print("Relevé non fatal", sk, event_id, ex)
            continue
        for pick_id, meta in items:
            ref = find_ref_odds(payload, meta)
            if ref and ref > 1:
                updates.append(f"UPDATE shadow_picks SET closing_odds = {float(ref)!r} WHERE id = {int(pick_id)} AND closing_odds IS NULL")
    for i in range(0, len(updates), 30):
        d1("; ".join(updates[i:i + 30]))
    print(f"{len(updates)} cote(s) de clôture relevée(s) ({calls} appel(s) PropLine).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
