"""Résultats d'hier : règle automatiquement les sélections en attente (buts) via ESPN et envoie le rapport Discord.

- Lit dans D1 (wrangler) les sélections des tickets en attente et les picks suivis (shadow picks).
- Récupère les scores terminés sur le tableau de bord public ESPN (gratuit, sans clé).
- Écrit le statut + le score des sélections résolues. Le STATUT DU TICKET reste à valider d'un clic sur le site.
- Cartons, volley et marchés exotiques ne sont pas lisibles via ESPN : ils sont listés « à vérifier à la main ».
"""
from __future__ import annotations

import datetime as dt
import difflib
import json
import os
import re
import subprocess
import sys
import unicodedata
import urllib.request
from concurrent.futures import ThreadPoolExecutor

LEAGUES = [
    "uefa.champions", "uefa.europa", "uefa.europa.conf", "eng.1", "eng.2", "eng.3", "eng.fa", "eng.league_cup",
    "esp.1", "esp.2", "esp.copa_del_rey", "ita.1", "ita.2", "ita.coppa_italia", "ger.1", "ger.2", "ger.dfb_pokal",
    "fra.1", "fra.2", "fra.coupe_de_france", "ned.1", "por.1", "bel.1", "tur.1", "sco.1", "gre.1", "den.1",
    "sui.1", "aut.1", "nor.1", "swe.1", "pol.1", "cze.1", "sau.1", "usa.1", "bra.1", "arg.1", "mex.1",
    "fifa.friendly", "fifa.world", "uefa.nations", "uefa.euroq", "fifa.worldq.uefa", "fifa.cwc",
    "uefa.wchampions", "eng.w.1", "fra.w.1", "esp.w.1", "ger.w.1",
]
ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer/{league}/scoreboard?dates={date}"
MAX_AGE_DAYS = 7


def norm(text: str) -> str:
    text = unicodedata.normalize("NFD", str(text or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def _tokens(text: str) -> set[str]:
    stop = {"fc", "cf", "sc", "ac", "as", "ss", "us", "afc", "sk", "kv", "fk", "bk", "club", "de", "la", "le", "1", "04", "05"}
    return {t for t in norm(text).split() if t not in stop} or set(norm(text).split())


def team_match(a: str, b: str) -> bool:
    ta, tb = _tokens(a), _tokens(b)
    if not ta or not tb:
        return False
    if ta == tb or ta <= tb or tb <= ta:
        return True
    return difflib.SequenceMatcher(None, norm(a), norm(b)).ratio() >= 0.86


def split_event(event_name: str) -> list[str]:
    return [p.strip() for p in re.split(r"\s+[–—-]\s+|\s+vs\.?\s+", event_name or "") if p.strip()]


def parse_games(payload: dict, league: str) -> list[dict]:
    games = []
    for event in payload.get("events", []) or []:
        comp = (event.get("competitions") or [{}])[0]
        sides = {c.get("homeAway"): c for c in comp.get("competitors", [])}
        if "home" not in sides or "away" not in sides:
            continue
        name = lambda c: (c.get("team") or {}).get("displayName") or ""
        try:
            hs, as_ = int(sides["home"].get("score")), int(sides["away"].get("score"))
        except (TypeError, ValueError):
            hs = as_ = None
        games.append({"id": f"{league}:{event.get('id')}", "league": league, "home": name(sides["home"]), "away": name(sides["away"]),
                      "hs": hs, "as": as_, "completed": bool((comp.get("status") or {}).get("type", {}).get("completed"))})
    return games


def find_game(games: list[dict], event_name: str, label: str = ""):
    parts = split_event(event_name)
    for g in games:
        if not g["completed"] or g["hs"] is None:
            continue
        if len(parts) >= 2:
            if (team_match(parts[0], g["home"]) and team_match(parts[1], g["away"])) or (team_match(parts[0], g["away"]) and team_match(parts[1], g["home"])):
                return g
        elif parts and (team_match(parts[0], g["home"]) or team_match(parts[0], g["away"])):
            return g
    return None


def _num(value):
    try:
        return float(str(value).replace(",", "."))
    except (TypeError, ValueError):
        return None


def _line(leg: dict):
    if leg.get("line") is not None:
        return _num(leg["line"])
    m = re.search(r"(\d+(?:[.,]\d+)?)", leg.get("selection_label") or "")
    return _num(m.group(1)) if m else None


def _under(leg: dict) -> bool:
    if leg.get("direction"):
        return norm(leg["direction"]).startswith("moins")
    return bool(re.search(r"moins|under|-\s?\d", norm(leg.get("selection_label"))))


def evaluate(leg: dict, game: dict):
    """Retourne (statut, score, détail) ou None si le marché n'est pas lisible depuis ESPN."""
    market = norm(leg.get("market_type"))
    line = _line(leg)
    hs, as_ = game["hs"], game["as"]
    detail = f"{game['home']} {hs}-{as_} {game['away']}"
    if market == "buts match" and line is not None:
        total = hs + as_
        won = total < line if _under(leg) else total > line
        return ("won" if won else "lost"), f"{hs}-{as_}", detail
    if market == "buts equipe" and line is not None:
        label = leg.get("selection_label") or ""
        home_hit, away_hit = team_match(label, game["home"]) or _tokens(game["home"]) <= _tokens(label), team_match(label, game["away"]) or _tokens(game["away"]) <= _tokens(label)
        if home_hit == away_hit:
            return None
        goals, other = (hs, as_) if home_hit else (as_, hs)
        won = goals < line if _under(leg) else goals > line
        return ("won" if won else "lost"), f"{goals}-{other}", detail
    if market.startswith("les deux equipes marquent"):
        return ("won" if hs > 0 and as_ > 0 else "lost"), f"{hs}-{as_}", detail
    return None


# ---------------------------------------------------------------- données
def fetch_games(dates: set[str]) -> list[dict]:
    wanted = set()
    for d in dates:
        day = dt.date.fromisoformat(d)
        wanted.update({day, day + dt.timedelta(days=1)})
    jobs = [(lg, d.strftime("%Y%m%d")) for d in sorted(wanted) for lg in LEAGUES]

    def one(job):
        league, date = job
        try:
            req = urllib.request.Request(ESPN.format(league=league, date=date), headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=25) as r:
                return parse_games(json.load(r), league)
        except Exception:
            return []

    seen, games = set(), []
    with ThreadPoolExecutor(8) as pool:
        for chunk in pool.map(one, jobs):
            for g in chunk:
                if g["id"] not in seen:
                    seen.add(g["id"]); games.append(g)
    return games


def d1(sql: str):
    out = subprocess.run(["npx", "wrangler", "d1", "execute", "DB", "--remote", "--json", "--command", sql], capture_output=True, text=True, check=True).stdout
    data = json.loads(out[out.index("["):])
    return data[0].get("results", []) if data else []


def build_report(day_label: str, tickets: dict, shadow: dict, manual: list[str], stale: int) -> str:
    lines = [f"📊 **Résultats — {day_label}**"]
    for title, info in tickets.items():
        legs = info["legs"]
        lines.append(f"\n🎫 **{title}** ({info['date']}{' · hors méthode' if info['off'] else ''})")
        for leg in legs:
            icon = {"won": "✅", "lost": "❌"}.get(leg["status"], "⏳")
            lines.append(f"{icon} {leg['label']}" + (f" — {leg['detail']}" if leg.get("detail") else ""))
        statuses = [leg["status"] for leg in legs]
        if "lost" in statuses:
            lines.append("➡️ **Ticket PERDU** — à valider sur le site (bouton « Ticket perdu »).")
        elif statuses and all(s == "won" for s in statuses):
            lines.append("➡️ **Ticket GAGNÉ** 🎉 — à valider sur le site (bouton « Ticket gagné »).")
        else:
            lines.append(f"➡️ {statuses.count('pending')} sélection(s) encore à régler.")
    if shadow["won"] + shadow["lost"]:
        total = shadow["won"] + shadow["lost"]
        lines.append(f"\n👻 **Picks suivis** : {shadow['won']}/{total} gagnés ({round(100 * shadow['won'] / total)} %).")
    if manual:
        lines.append("\n🔎 **À vérifier à la main** (cartons, volley…) :\n" + "\n".join(f"• {m}" for m in manual[:12]))
    if stale:
        lines.append(f"\n⚠️ {stale} sélection(s) de plus de {MAX_AGE_DAYS} jours non réglée(s) : à valider à la main.")
    if len(lines) == 1:
        lines.append("Rien à régler aujourd'hui.")
    return "\n".join(lines)


def post_discord(text: str):
    hook = os.environ.get("DISCORD_WEBHOOK", "").strip()
    if not hook or os.environ.get("DRY_RUN"):
        print(text); return
    for i in range(0, len(text), 1900):
        req = urllib.request.Request(hook, data=json.dumps({"content": text[i:i + 1900]}).encode(), headers={"content-type": "application/json", "User-Agent": "MatchLens"}, method="POST")
        urllib.request.urlopen(req, timeout=25).read()


def main() -> int:
    today = dt.date.today()
    legs = d1("SELECT s.id, s.ticket_id, t.ticket_date, t.title, t.method, s.event_name, s.market_type, s.direction, s.line, s.selection_label, s.status "
              "FROM selections s JOIN tickets t ON t.id = s.ticket_id WHERE t.status = 'pending' ORDER BY t.ticket_date, s.sort_order")
    picks = d1("SELECT id, pick_date, event_name, market_type, direction, line, selection_label FROM shadow_picks WHERE status = 'pending' "
               f"AND pick_date < '{today.isoformat()}'")
    limit = (today - dt.timedelta(days=MAX_AGE_DAYS)).isoformat()
    dates = {r["ticket_date"] for r in legs if r["ticket_date"] >= limit} | {r["pick_date"] for r in picks if r["pick_date"] >= limit}
    games = fetch_games(dates) if dates else []

    updates, tickets, manual, stale = [], {}, [], 0
    for r in legs:
        key = f"{r['title']}"
        entry = tickets.setdefault(key, {"date": r["ticket_date"], "off": r["method"] == "off_method", "legs": []})
        item = {"label": r["selection_label"], "status": r["status"], "detail": ""}
        if r["status"] == "pending":
            if r["ticket_date"] < limit:
                stale += 1
            else:
                game = find_game(games, r["event_name"], r["selection_label"])
                res = evaluate(r, game) if game else None
                if res:
                    item.update(status=res[0], detail=res[2])
                    updates.append(f"UPDATE selections SET status = '{res[0]}', score = '{res[1]}' WHERE id = {int(r['id'])} AND status = 'pending'")
                elif game is None and r["ticket_date"] < today.isoformat():
                    manual.append(f"{r['selection_label']} ({r['event_name']}) — résultat introuvable ou marché non lisible")
        entry["legs"].append(item)
    # On ne rapporte que les tickets qui ont bougé ou qui sont complets.
    tickets = {k: v for k, v in tickets.items() if any(l["detail"] for l in v["legs"])}

    shadow = {"won": 0, "lost": 0}
    now = dt.datetime.utcnow().isoformat(timespec="seconds") + "Z"
    for p in picks:
        if p["pick_date"] < limit:
            continue
        game = find_game(games, p["event_name"], p["selection_label"])
        res = evaluate(p, game) if game else None
        if res:
            shadow[res[0]] += 1
            updates.append(f"UPDATE shadow_picks SET status = '{res[0]}', settled_at = '{now}' WHERE id = {int(p['id'])} AND status = 'pending'")

    for i in range(0, len(updates), 40):
        d1("; ".join(updates[i:i + 40]))
    yesterday = today - dt.timedelta(days=1)
    post_discord(build_report(yesterday.strftime("%d/%m/%Y"), tickets, shadow, manual, stale))
    print(f"{len(updates)} mise(s) à jour, {len(games)} match(s) ESPN lus.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
