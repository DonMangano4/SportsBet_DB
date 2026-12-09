"""Enregistre dans D1 (table shadow_picks, source « digest ») toutes les jambes analysées du digest du matin.

Chaque jambe garde sa cote du matin, ses probabilités modèle/marché et son score de solidité ; elle sera réglée
le lendemain (daily_results.py) et sa cote de clôture sera relevée avant le coup d'envoi (closing_snapshot.py).
Idempotent : relancer le script le même jour n'ajoute aucun doublon."""
from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path

MARKETS = {"team_goals": "Buts équipe", "match_goals": "Buts match", "set_handicap": "Handicap sets"}


def _fr(x: float) -> str:
    return f"{x:g}".replace(".", ",")


def _utc(value) -> str | None:
    try:
        return dt.datetime.fromisoformat(str(value).replace("Z", "+00:00")).astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except (TypeError, ValueError):
        return None


def build_rows(digest: dict) -> list[dict]:
    rows = []
    for leg in digest.get("all_legs") or []:
        fam, line, team = leg.get("family"), leg.get("line"), leg.get("team")
        if fam not in MARKETS or line is None:
            continue
        if fam == "team_goals" and team:
            label, direction = f"{team} +{_fr(line)} buts", "Plus de"
        elif fam == "match_goals":
            label, direction = f"Plus de {_fr(line)} buts (match)", "Plus de"
        else:
            label, direction = f"{team} handicap {line:+g}".replace(".", ","), None
        rows.append({
            "pick_key": f"digest-{digest['date']}-{leg['event_id']}-{fam}-{team}-{line}",
            "pick_date": digest["date"], "sport": "Volleyball" if fam == "set_handicap" else "Football", "league": leg.get("league"),
            "event_id": leg["event_id"], "event_name": f"{leg.get('home')} – {leg.get('away')}", "market_type": MARKETS[fam],
            "direction": direction, "line": line, "selection_label": label, "odds": leg["odds"],
            "model_probability": leg.get("model"), "market_probability": leg.get("market"),
            "kickoff": _utc(leg.get("kickoff_iso")), "solidity": int(leg["score"]), "validated": 1 if leg.get("validated") else 0,
            "meta": json.dumps({**(leg.get("ref") or {}), "family": fam}, ensure_ascii=False),
        })
    return rows


def _q(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)):
        return repr(float(value)) if isinstance(value, float) else str(value)
    return "'" + str(value).replace("'", "''") + "'"


def insert_sql(row: dict, owner: str, now_iso: str) -> str:
    cols = ["owner_email", "pick_key", "pick_date", "source", "sport", "league", "event_id", "event_name", "market_type", "direction", "line",
            "selection_label", "odds", "status", "model_probability", "market_probability", "kickoff", "created_at", "solidity", "validated", "meta"]
    vals = [owner, row["pick_key"], row["pick_date"], "digest", row["sport"], row["league"], row["event_id"], row["event_name"], row["market_type"],
            row["direction"], row["line"], row["selection_label"], row["odds"], "pending", row["model_probability"], row["market_probability"],
            row["kickoff"], now_iso, row["solidity"], row["validated"], row["meta"]]
    return f"INSERT OR IGNORE INTO shadow_picks ({', '.join(cols)}) VALUES ({', '.join(_q(v) for v in vals)})"


def main(path: str = "scan-output/daily-digest.json") -> int:
    from daily_results import d1
    digest = json.loads(Path(path).read_text(encoding="utf-8"))
    rows = build_rows(digest)
    if not rows:
        print("Digest vide : rien à enregistrer.")
        return 0
    owner_rows = d1("SELECT owner_email FROM tickets LIMIT 1")
    if not owner_rows:
        print("Propriétaire introuvable (aucun ticket) : enregistrement annulé.")
        return 1
    owner = owner_rows[0]["owner_email"]
    now_iso = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    statements = [insert_sql(r, owner, now_iso) for r in rows]
    for i in range(0, len(statements), 15):
        d1("; ".join(statements[i:i + 15]))
    print(f"{len(rows)} jambe(s) du digest enregistrée(s) pour le suivi.")
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
