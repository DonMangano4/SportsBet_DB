"""Résultats d'hier : règle automatiquement les sélections en attente (buts) via ESPN et envoie le rapport Discord.

- Lit dans D1 (wrangler) les sélections des tickets en attente et les picks suivis (shadow picks).
- Récupère les scores terminés sur le tableau de bord public ESPN (gratuit, sans clé).
- Écrit le statut + le score des sélections résolues. Le statut du ticket suit (perdu dès qu'une jambe est perdue, gagné quand toutes le sont) ; modifiable sur le site.
- Volley : handicaps de sets via LVF / LNV / Pologne. Cartons et marchés exotiques ne sont pas lisibles : ils sont listés « à vérifier à la main ».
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
import apisports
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


def _load_aliases() -> tuple[dict, set]:
    try:
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "team-aliases.json")
        data = json.load(open(path, encoding="utf-8"))
        return {norm(k): norm(v) for k, v in (data.get("tokens") or {}).items()}, {norm(x) for x in data.get("drop") or []}
    except Exception:  # noqa: BLE001
        return {}, set()


ALIASES, DROPPED = _load_aliases()


def _tokens(text: str) -> set[str]:
    stop = {"fc", "cf", "sc", "ac", "as", "ss", "us", "afc", "sk", "kv", "fk", "bk", "club", "de", "la", "le", "1", "04", "05"} | DROPPED
    words = [ALIASES.get(t, t) for t in norm(text).split()]
    return {t for t in words if t not in stop} or set(words)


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
    label = norm(leg.get("selection_label"))
    # « Plus de … » l'emporte : un libellé de marché « Plus de/Moins de » ne doit jamais être lu comme un Moins de.
    if re.match(r"(plus|over|\+)", label) or re.search(r"\bplus de\b|\bover\b", label):
        return False
    return bool(re.search(r"\bmoins\b|\bunder\b", label)) or bool(re.search(r"(?<![\w])-\s?\d", str(leg.get("selection_label") or "")))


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


def _parse_time(value):
    try:
        return dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None


def find_volley(events: list[dict], event_name: str, day: str):
    """Match de volley terminé (sets connus) entre les deux équipes, le jour du pari ou le lendemain."""
    parts = split_event(event_name)
    if len(parts) < 2:
        return None
    start = dt.date.fromisoformat(day)
    for e in events:
        when = _parse_time(e.get("time"))
        if when is not None and not (start <= when.date() <= start + dt.timedelta(days=1)):
            continue
        if not isinstance(e.get("hs"), int) or not isinstance(e.get("as"), int):
            continue
        if (team_match(parts[0], e["home"]) and team_match(parts[1], e["away"])) or (team_match(parts[0], e["away"]) and team_match(parts[1], e["home"])):
            return e
    return None


def evaluate_volley(leg: dict, event: dict):
    """Handicap de sets (±1,5) : retourne (statut, score en sets, détail) ou None."""
    if norm(leg.get("market_type")) != "handicap sets":
        return None
    line = _line(leg)
    team = re.split(r"\s+handicap", leg.get("selection_label") or "", flags=re.I)[0].strip()
    if line is None or not team:
        return None
    home_hit, away_hit = team_match(team, event["home"]), team_match(team, event["away"])
    if home_hit == away_hit:
        return None
    own, other = (event["hs"], event["as"]) if home_hit else (event["as"], event["hs"])
    return ("won" if own - other + line > 0 else "lost"), f"{own}-{other}", f"{event['home']} {event['hs']}-{event['as']} {event['away']}"


def fetch_volley() -> list[dict]:
    """Résultats officiels de volley : Italie (LVF), France (LNV), Pologne. Ne lève jamais."""
    events: list[dict] = []
    try:
        from volleyball_history import collect_history
        events += collect_history(dt.datetime.now(dt.timezone.utc))[0]
    except Exception as error:  # noqa: BLE001
        print("volley LVF non lu:", str(error)[:120])
    try:
        from volley_sources import collect_extra
        events += collect_extra()[0]
    except Exception as error:  # noqa: BLE001
        print("volley LNV/PL non lu:", str(error)[:120])
    return events


def loss_streak_notice(statuses: list[str], today: dt.date) -> str:
    """Rappel (jamais un blocage) : deux pertes de suite → mise réduite 3 jours. `statuses` = tickets réglés, du plus récent au plus ancien."""
    if len(statuses) >= 2 and statuses[0] == "lost" and statuses[1] == "lost":
        until = (today + dt.timedelta(days=3)).strftime("%d/%m")
        return f"⚠️ **Deux pertes de suite** : mise réduite jusqu'au {until}, puis retour à la normale. Rien n'est bloqué."
    return ""


TIERS = [("🟢 Solide", 70, 101), ("🟡 Correct", 50, 70), ("🔴 Fragile", 0, 50)]


def calibration_line(rows: list[dict]) -> str:
    """« Solidité vs réalité » : taux de réussite des jambes du digest par palier de solidité."""
    settled = [r for r in rows if r.get("status") in ("won", "lost") and r.get("solidity") is not None]
    if not settled:
        return ""
    parts = []
    for title, lo, hi in TIERS:
        group = [r for r in settled if lo <= int(r["solidity"]) < hi]
        if group:
            wins = sum(r["status"] == "won" for r in group)
            parts.append(f"{title} {wins}/{len(group)} ({round(100 * wins / len(group))} %)")
    return f"📐 **Solidité vs réalité** ({len(settled)} jambes du digest réglées) : " + " · ".join(parts)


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


def build_report(day_label: str, tickets: dict, shadow: dict, manual: list[str], stale: int, calibration: str = "") -> str:
    lines = [f"📊 **Résultats — {day_label}**"]
    for title, info in tickets.items():
        legs = info["legs"]
        lines.append(f"\n🎫 **{title}** ({info['date']}{' · hors méthode' if info['off'] else ''})")
        for leg in legs:
            icon = {"won": "✅", "lost": "❌"}.get(leg["status"], "⏳")
            lines.append(f"{icon} {leg['label']}" + (f" — {leg['detail']}" if leg.get("detail") else ""))
        statuses = [leg["status"] for leg in legs]
        if "lost" in statuses:
            lines.append("➡️ **Ticket PERDU** — statut mis à jour automatiquement (modifiable sur le site).")
        elif statuses and all(s == "won" for s in statuses):
            lines.append("➡️ **Ticket GAGNÉ** 🎉 — statut mis à jour automatiquement (modifiable sur le site).")
        else:
            lines.append(f"➡️ {statuses.count('pending')} sélection(s) encore à régler.")
    if shadow["won"] + shadow["lost"]:
        total = shadow["won"] + shadow["lost"]
        lines.append(f"\n👻 **Picks suivis** : {shadow['won']}/{total} gagnés ({round(100 * shadow['won'] / total)} %).")
    if calibration:
        lines.append("\n" + calibration)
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


def resolve(row: dict, day: str, games: list[dict], vevents: list[dict]):
    """(résultat, trouvé) : résultat = (statut, score, détail) ou None si le marché n'est pas lisible."""
    if norm(row.get("market_type")) == "handicap sets":
        event = find_volley(vevents, row["event_name"], day) if vevents else None
        return (evaluate_volley(row, event) if event else None), event is not None
    game = find_game(games, row["event_name"], row.get("selection_label") or "")
    return (evaluate(row, game) if game else None), game is not None


def main() -> int:
    today = dt.date.today()
    legs = d1("SELECT s.id, s.ticket_id, t.ticket_date, t.title, t.method, s.event_name, s.market_type, s.direction, s.line, s.selection_label, s.status "
              "FROM selections s JOIN tickets t ON t.id = s.ticket_id WHERE t.status = 'pending' ORDER BY t.ticket_date, s.sort_order")
    picks = d1("SELECT id, pick_date, event_name, market_type, direction, line, selection_label FROM shadow_picks WHERE status = 'pending' "
               f"AND pick_date < '{today.isoformat()}'")
    limit = (today - dt.timedelta(days=MAX_AGE_DAYS)).isoformat()
    dates = {r["ticket_date"] for r in legs if r["ticket_date"] >= limit} | {r["pick_date"] for r in picks if r["pick_date"] >= limit}
    games = fetch_games(dates) if dates else []
    needs_volley = any(norm(r["market_type"]) == "handicap sets" for r in [*legs, *picks])
    vevents = fetch_volley() if needs_volley else []
    # API-Sports en complément (ESPN/LVF/LNV restent prioritaires) : couvre notamment la Corée, la Turquie, la Chine.
    wanted = set()
    for d in dates:
        day = dt.date.fromisoformat(d)
        wanted.update({d, (day + dt.timedelta(days=1)).isoformat()})
    extra = apisports.fetch(wanted, sports=("football", "volleyball") if needs_volley else ("football",)) if wanted else []
    games += [g for g in extra if g["sport"] == "football"]
    vevents += [g for g in extra if g["sport"] == "volleyball" and g["completed"]]

    updates, tickets, manual, stale, touched = [], {}, [], 0, set()
    for r in legs:
        key = f"{r['title']}"
        entry = tickets.setdefault(key, {"date": r["ticket_date"], "off": r["method"] == "off_method", "legs": []})
        item = {"label": r["selection_label"], "status": r["status"], "detail": ""}
        if r["status"] == "pending":
            if r["ticket_date"] < limit:
                stale += 1
            else:
                res, found = resolve(r, r["ticket_date"], games, vevents)
                if res:
                    item.update(status=res[0], detail=res[2])
                    touched.add(int(r["ticket_id"]))
                    updates.append(f"UPDATE selections SET status = '{res[0]}', score = '{res[1]}' WHERE id = {int(r['id'])} AND status = 'pending'")
                elif r["ticket_date"] < today.isoformat():
                    manual.append(f"{r['selection_label']} ({r['event_name']}) — résultat introuvable ou marché non lisible")
        entry["legs"].append(item)
    # On ne rapporte que les tickets qui ont bougé ou qui sont complets.
    tickets = {k: v for k, v in tickets.items() if any(l["detail"] for l in v["legs"])}

    shadow = {"won": 0, "lost": 0}
    now = dt.datetime.utcnow().isoformat(timespec="seconds") + "Z"
    for p in picks:
        if p["pick_date"] < limit:
            continue
        res, _ = resolve(p, p["pick_date"], games, vevents)
        if res:
            shadow[res[0]] += 1
            updates.append(f"UPDATE shadow_picks SET status = '{res[0]}', settled_at = '{now}' WHERE id = {int(p['id'])} AND status = 'pending'")

    for i in range(0, len(updates), 40):
        d1("; ".join(updates[i:i + 40]))
    # Statut des tickets touchés : perdu dès qu'une jambe est perdue ; gagné quand toutes sont gagnées (annulées ignorées).
    # Même règle que le site ; un clic sur le site peut toujours corriger.
    if touched:
        ids = ", ".join(str(i) for i in sorted(touched))
        d1(f"UPDATE tickets SET status = 'lost' WHERE status = 'pending' AND id IN ({ids}) AND id IN (SELECT ticket_id FROM selections WHERE status = 'lost')")
        d1(f"UPDATE tickets SET status = 'won' WHERE status = 'pending' AND id IN ({ids}) AND id IN "
           "(SELECT ticket_id FROM selections GROUP BY ticket_id HAVING SUM(status = 'won') > 0 AND SUM(status NOT IN ('won', 'void')) = 0)")
    streak = loss_streak_notice([r["status"] for r in d1("SELECT status FROM tickets WHERE status IN ('won', 'lost') AND method != 'off_method' ORDER BY ticket_date DESC, id DESC LIMIT 2")], today)
    calibration = calibration_line(d1("SELECT solidity, status FROM shadow_picks WHERE source = 'digest' AND status IN ('won', 'lost')"))
    yesterday = today - dt.timedelta(days=1)
    post_discord(build_report(yesterday.strftime("%d/%m/%Y"), tickets, shadow, manual, stale, "\n".join(x for x in (streak, calibration) if x)))
    print(f"{len(updates)} mise(s) à jour, {len(games)} match(s) ESPN lus, {len(vevents)} résultat(s) de volley lus, {apisports.CALLS} requête(s) API-Sports.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
