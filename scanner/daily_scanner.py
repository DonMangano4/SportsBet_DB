import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

API_HOST = "https://api.the-odds-api.com"
API_KEY = os.environ.get("ODDS_API_KEY", "").strip()
DISCORD_WEBHOOK = os.environ.get("DISCORD_WEBHOOK", "").strip()

REGION = "eu"
DAILY_CREDIT_CAP = int(os.environ.get("DAILY_CREDIT_CAP", "14"))
MAX_DEEP_FOOTBALL = int(os.environ.get("MAX_DEEP_FOOTBALL", "2"))
MAX_ALERTS = int(os.environ.get("MAX_ALERTS", "12"))

# We deliberately whitelist competitions we actually care about. The free /sports endpoint
# tells us which of these are currently active before any paid odds calls are made.
TARGET_KEYS = {
    # Football
    "soccer_epl",
    "soccer_efl_champ",
    "soccer_germany_bundesliga",
    "soccer_italy_serie_a",
    "soccer_spain_la_liga",
    "soccer_france_ligue_one",
    "soccer_france_ligue_two",
    "soccer_portugal_primeira_liga",
    "soccer_netherlands_eredivisie",
    "soccer_belgium_first_div",
    "soccer_belgium_first_div_b",
    "soccer_scotland_premiership",
    "soccer_turkey_super_league",
    "soccer_denmark_superliga",
    "soccer_austria_bundesliga",
    "soccer_switzerland_superleague",
    "soccer_sweden_allsvenskan",
    # Basketball
    "basketball_euroleague",
    "basketball_nba",
}


def request_json(path, params=None):
    params = dict(params or {})
    params["apiKey"] = API_KEY
    url = f"{API_HOST}{path}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(url, headers={"User-Agent": "TheDonBetScanner/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read().decode("utf-8")
            data = json.loads(raw)
            headers = {
                "remaining": _to_int(r.headers.get("x-requests-remaining")),
                "used": _to_int(r.headers.get("x-requests-used")),
                "last": _to_int(r.headers.get("x-requests-last")),
            }
            return data, headers
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code} on {path}: {body[:500]}") from e


def _to_int(v):
    try:
        return int(v) if v is not None else None
    except (TypeError, ValueError):
        return None


def post_discord(content):
    payload = json.dumps({"content": content}).encode("utf-8")
    req = urllib.request.Request(
        DISCORD_WEBHOOK,
        data=payload,
        headers={"Content-Type": "application/json", "User-Agent": "TheDonBetScanner/1.0"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        if r.status not in (200, 204):
            raise RuntimeError(f"Discord returned HTTP {r.status}")


def belgium_day_window():
    tz = ZoneInfo("Europe/Brussels")
    now_local = datetime.now(tz)
    start_local = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    end_local = start_local + timedelta(days=1) - timedelta(seconds=1)
    return (
        now_local,
        start_local.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"),
        end_local.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"),
    )


def free_today_events(sport_key, start_utc, end_utc):
    # /events is quota-free. This prevents us spending a credit on a league with no game today.
    data, headers = request_json(
        f"/v4/sports/{sport_key}/events",
        {"commenceTimeFrom": start_utc, "commenceTimeTo": end_utc, "dateFormat": "iso"},
    )
    return data, headers


def extract_best_h2h(event):
    best = {}
    source = {}
    for bookmaker in event.get("bookmakers", []):
        for market in bookmaker.get("markets", []):
            if market.get("key") != "h2h":
                continue
            for outcome in market.get("outcomes", []):
                name = outcome.get("name")
                price = outcome.get("price")
                if not isinstance(price, (int, float)) or not name:
                    continue
                if name not in best or price > best[name]:
                    best[name] = float(price)
                    source[name] = bookmaker.get("title", bookmaker.get("key", "?"))
    return best, source


def favorite_from_h2h(event):
    best, source = extract_best_h2h(event)
    teams = [event.get("home_team"), event.get("away_team")]
    candidates = [(t, best[t], source.get(t, "?")) for t in teams if t in best]
    if not candidates:
        return None
    team, price, book = min(candidates, key=lambda x: x[1])
    return {"team": team, "price": price, "book": book}


def market_rows(event_odds, target_team):
    rows = []
    wanted = {"team_totals", "alternate_team_totals"}
    for bookmaker in event_odds.get("bookmakers", []):
        for market in bookmaker.get("markets", []):
            if market.get("key") not in wanted:
                continue
            for out in market.get("outcomes", []):
                # Team total outcomes typically include description=team, name=Over/Under, point=line.
                if out.get("description") != target_team:
                    continue
                if out.get("name") not in ("Over", "Under"):
                    continue
                price = out.get("price")
                point = out.get("point")
                if not isinstance(price, (int, float)) or not isinstance(point, (int, float)):
                    continue
                rows.append({
                    "market": market.get("key"),
                    "side": out.get("name"),
                    "line": float(point),
                    "price": float(price),
                    "book": bookmaker.get("title", bookmaker.get("key", "?")),
                })
    return rows


def best_by_line(rows):
    merged = {}
    for row in rows:
        key = (row["side"], row["line"])
        if key not in merged or row["price"] > merged[key]["price"]:
            merged[key] = row
    return sorted(merged.values(), key=lambda r: (r["line"], r["side"]))


def choose_protective_team_market(rows):
    # This is a shortlist, not a final betting decision. We deliberately surface the
    # protective high ceiling first, because our method asks which scenario is hardest to lose.
    if not rows:
        return None
    rows = best_by_line(rows)
    unders = [r for r in rows if r["side"] == "Under" and 3.5 <= r["line"] <= 5.5 and r["price"] >= 1.10]
    overs = [r for r in rows if r["side"] == "Over" and 0.5 <= r["line"] <= 2.5 and r["price"] >= 1.10]
    if unders:
        # Prefer the highest protective ceiling, but avoid microscopic prices when possible.
        unders.sort(key=lambda r: (r["line"], r["price"]), reverse=True)
        return unders[0]
    if overs:
        overs.sort(key=lambda r: (r["line"], -r["price"]))
        return overs[0]
    return None


def format_time(iso):
    try:
        dt = datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(ZoneInfo("Europe/Brussels"))
        return dt.strftime("%H:%M")
    except Exception:
        return "?"


def main():
    if not API_KEY or not DISCORD_WEBHOOK:
        print("Missing ODDS_API_KEY or DISCORD_WEBHOOK", file=sys.stderr)
        return 2

    now_local, start_utc, end_utc = belgium_day_window()
    sports, quota = request_json("/v4/sports/", {})
    active = {s.get("key"): s for s in sports if s.get("active")}

    # Automatically include active volleyball competitions, but cap them so one busy day
    # cannot consume the whole monthly quota.
    volleyball_keys = sorted(k for k in active if k and k.startswith("volleyball_"))[:4]
    candidate_keys = [k for k in TARGET_KEYS if k in active] + volleyball_keys

    today = []
    for key in sorted(set(candidate_keys)):
        try:
            events, _ = free_today_events(key, start_utc, end_utc)
        except RuntimeError as e:
            print(f"Free event discovery failed for {key}: {e}", file=sys.stderr)
            continue
        if events:
            today.append((key, active[key], events))

    credits_spent = 0
    discoveries = []
    latest_quota = quota

    # Paid stage 1: only competitions that actually have a match today.
    for sport_key, sport_meta, _events in today:
        if credits_spent + 1 > DAILY_CREDIT_CAP:
            break
        odds, q = request_json(
            f"/v4/sports/{sport_key}/odds/",
            {
                "regions": REGION,
                "markets": "h2h",
                "oddsFormat": "decimal",
                "dateFormat": "iso",
                "commenceTimeFrom": start_utc,
                "commenceTimeTo": end_utc,
            },
        )
        latest_quota = q
        credits_spent += q.get("last") or 0
        for event in odds:
            fav = favorite_from_h2h(event)
            if fav:
                discoveries.append({
                    "sport_key": sport_key,
                    "sport_title": sport_meta.get("title", sport_key),
                    "group": sport_meta.get("group", ""),
                    "event": event,
                    "favorite": fav,
                })

    # Stronger favourites rise to the top, but this is just a discovery score.
    discoveries.sort(key=lambda d: d["favorite"]["price"])

    football = [d for d in discoveries if d["sport_key"].startswith("soccer_")]
    deep_targets = [d for d in football if d["favorite"]["price"] <= 1.75][:MAX_DEEP_FOOTBALL]

    # Paid stage 2: advanced team totals only on the strongest football candidates.
    for item in deep_targets:
        # At worst two returned markets in one region = two credits.
        if credits_spent + 2 > DAILY_CREDIT_CAP:
            break
        ev = item["event"]
        try:
            deep, q = request_json(
                f"/v4/sports/{item['sport_key']}/events/{ev['id']}/odds",
                {
                    "regions": REGION,
                    "markets": "team_totals,alternate_team_totals",
                    "oddsFormat": "decimal",
                    "dateFormat": "iso",
                },
            )
        except RuntimeError as e:
            print(f"Deep scan failed for {ev.get('id')}: {e}", file=sys.stderr)
            continue
        latest_quota = q
        credits_spent += q.get("last") or 0
        rows = market_rows(deep, item["favorite"]["team"])
        item["team_total_rows"] = best_by_line(rows)
        item["protective"] = choose_protective_team_market(rows)

    # Build a concise Discord digest. Prices are source-api prices, not Betano prices.
    lines = [
        f"🎯 **TheDonBet — scan {now_local.strftime('%d/%m/%Y')}**",
        f"Matchs du jour détectés: **{len(discoveries)}** | coût de ce scan: **{credits_spent} crédit(s)**",
    ]

    if latest_quota.get("remaining") is not None:
        lines.append(
            f"Quota API: **{latest_quota.get('remaining')} restant(s)** / **{latest_quota.get('used')} utilisé(s)**"
        )

    if not discoveries:
        lines.append("Aucun candidat exploitable dans les compétitions suivies aujourd’hui.")
    else:
        lines.append("\n**Top candidats — à vérifier ensuite sur Betano**")
        for item in discoveries[:MAX_ALERTS]:
            ev = item["event"]
            fav = item["favorite"]
            icon = "⚽" if item["sport_key"].startswith("soccer_") else ("🏐" if item["sport_key"].startswith("volleyball_") else "🏀")
            lines.append(
                f"{icon} **{item['sport_title']}** — {format_time(ev.get('commence_time', ''))} — "
                f"{ev.get('home_team')} vs {ev.get('away_team')} | favori marché: **{fav['team']} @ {fav['price']:.2f}** ({fav['book']})"
            )
            p = item.get("protective")
            if p:
                side = "moins de" if p["side"] == "Under" else "plus de"
                lines.append(
                    f"↳ marché équipe repéré: **{fav['team']} {side} {p['line']:.1f} @ {p['price']:.2f}** ({p['book']}) — à comparer aux lignes voisines"
                )
            elif item["sport_key"].startswith("volleyball_"):
                lines.append("↳ contrôle manuel prioritaire Betano: **+3,5 sets / -1,5 set / ML** selon format best-of-5")

    lines.append(
        "\n⚠️ Les cotes ci-dessus viennent de l’API, **pas de Betano**. Elles servent uniquement à présélectionner; on valide ensuite la cote exacte Betano + contexte avant de poster un ticket."
    )

    # Discord has a 2000-character limit per message. Chunk on line boundaries.
    chunks = []
    current = ""
    for line in lines:
        addition = line + "\n"
        if len(current) + len(addition) > 1900:
            chunks.append(current.rstrip())
            current = addition
        else:
            current += addition
    if current.strip():
        chunks.append(current.rstrip())

    for chunk in chunks:
        post_discord(chunk)

    os.makedirs("data", exist_ok=True)
    output = {
        "generated_at": now_local.isoformat(),
        "credits_spent": credits_spent,
        "quota": latest_quota,
        "competitions_with_events": [x[0] for x in today],
        "candidates": [
            {
                "sport_key": d["sport_key"],
                "sport_title": d["sport_title"],
                "event_id": d["event"].get("id"),
                "commence_time": d["event"].get("commence_time"),
                "home_team": d["event"].get("home_team"),
                "away_team": d["event"].get("away_team"),
                "favorite": d["favorite"],
                "protective": d.get("protective"),
            }
            for d in discoveries[:MAX_ALERTS]
        ],
    }
    with open("data/scanner_results.json", "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)

    print(json.dumps(output, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
