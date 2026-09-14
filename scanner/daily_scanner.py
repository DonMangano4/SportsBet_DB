import json
import os
import statistics
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

API_HOST = "https://api.the-odds-api.com"
API_KEY = os.environ.get("ODDS_API_KEY", "").strip()
DISCORD_WEBHOOK = os.environ.get("DISCORD_WEBHOOK", "").strip()

DISCOVERY_REGION = "eu"
DEEP_REGION = "uk"
DAILY_CREDIT_CAP = int(os.environ.get("DAILY_CREDIT_CAP", "14"))
MAX_DEEP_FOOTBALL = int(os.environ.get("MAX_DEEP_FOOTBALL", "2"))
MAX_ALERTS = int(os.environ.get("MAX_ALERTS", "12"))
MAX_VOLLEY_COMPETITIONS = int(os.environ.get("MAX_VOLLEY_COMPETITIONS", "4"))

BLOCKED_BOOK_KEYS = {"betfair", "betfair_ex_eu", "betfair_ex_uk", "matchbook", "smarkets"}

FOOTBALL_KEYS = {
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
}


def _to_int(v):
    try:
        return int(v) if v is not None else None
    except (TypeError, ValueError):
        return None


def request_json(path, params=None):
    params = dict(params or {})
    params["apiKey"] = API_KEY
    url = f"{API_HOST}{path}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(url, headers={"User-Agent": "TheDonBetScanner/3.0"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            data = json.loads(r.read().decode("utf-8"))
            headers = {
                "remaining": _to_int(r.headers.get("x-requests-remaining")),
                "used": _to_int(r.headers.get("x-requests-used")),
                "last": _to_int(r.headers.get("x-requests-last")),
            }
            return data, headers
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code} on {path}: {body[:500]}") from e


def post_discord(content):
    payload = json.dumps({"content": content}).encode("utf-8")
    req = urllib.request.Request(
        DISCORD_WEBHOOK,
        data=payload,
        headers={"Content-Type": "application/json", "User-Agent": "TheDonBetScanner/3.0"},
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
    return request_json(
        f"/v4/sports/{sport_key}/events",
        {"commenceTimeFrom": start_utc, "commenceTimeTo": end_utc, "dateFormat": "iso"},
    )


def is_blocked_book(bookmaker):
    key = str(bookmaker.get("key", "")).lower()
    title = str(bookmaker.get("title", "")).lower()
    return key in BLOCKED_BOOK_KEYS or "betfair" in key or "betfair" in title


def favorite_from_h2h(event):
    prices = {}
    for bookmaker in event.get("bookmakers", []):
        if is_blocked_book(bookmaker):
            continue
        for market in bookmaker.get("markets", []):
            if market.get("key") != "h2h":
                continue
            for outcome in market.get("outcomes", []):
                name = outcome.get("name")
                price = outcome.get("price")
                if name and isinstance(price, (int, float)):
                    prices.setdefault(name, []).append(float(price))

    teams = [event.get("home_team"), event.get("away_team")]
    candidates = []
    for team in teams:
        vals = prices.get(team, [])
        if vals:
            candidates.append((team, statistics.median(vals), len(vals)))
    if not candidates:
        return None
    team, price, books = min(candidates, key=lambda x: x[1])
    return {"team": team, "discovery_price": round(price, 3), "books": books}


def market_rows(event_odds, target_team):
    rows = []
    wanted = {"team_totals", "alternate_team_totals"}
    for bookmaker in event_odds.get("bookmakers", []):
        if is_blocked_book(bookmaker):
            continue
        for market in bookmaker.get("markets", []):
            if market.get("key") not in wanted:
                continue
            for out in market.get("outcomes", []):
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


def priority_rows(rows):
    wanted = {
        ("Over", 0.5), ("Over", 1.5), ("Over", 2.5),
        ("Under", 3.5), ("Under", 4.5), ("Under", 5.5),
    }
    return [r for r in best_by_line(rows) if (r["side"], r["line"]) in wanted]


def choose_protective_team_market(rows):
    rows = priority_rows(rows)
    if not rows:
        return None
    unders = [r for r in rows if r["side"] == "Under" and r["price"] >= 1.10]
    if unders:
        unders.sort(key=lambda r: (r["line"], r["price"]), reverse=True)
        return unders[0]
    overs = [r for r in rows if r["side"] == "Over" and r["price"] >= 1.10]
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


def format_team_line(row, team):
    side = "plus de" if row["side"] == "Over" else "moins de"
    return f"{team} {side} {row['line']:.1f} @ {row['price']:.2f} ({row['book']})"


def discover_competitions(active, keys, start_utc, end_utc):
    today = []
    for key in sorted(k for k in keys if k in active):
        try:
            events, _ = free_today_events(key, start_utc, end_utc)
        except RuntimeError as e:
            print(f"Free event discovery failed for {key}: {e}", file=sys.stderr)
            continue
        if events:
            today.append((key, active[key]))
    return today


def paid_h2h_discovery(today, start_utc, end_utc, credits_spent, latest_quota):
    discoveries = []
    for sport_key, sport_meta in today:
        if credits_spent + 1 > DAILY_CREDIT_CAP:
            break
        odds, q = request_json(
            f"/v4/sports/{sport_key}/odds/",
            {
                "regions": DISCOVERY_REGION,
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
                    "event": event,
                    "favorite": fav,
                })
    discoveries.sort(key=lambda d: d["favorite"]["discovery_price"])
    return discoveries, credits_spent, latest_quota


def main():
    if not API_KEY or not DISCORD_WEBHOOK:
        print("Missing ODDS_API_KEY or DISCORD_WEBHOOK", file=sys.stderr)
        return 2

    now_local, start_utc, end_utc = belgium_day_window()
    sports, quota = request_json("/v4/sports/", {})
    active = {s.get("key"): s for s in sports if s.get("active")}

    # Football whitelist + dynamic volleyball detection. If The Odds API ever exposes
    # volleyball_* keys, they are picked up automatically without another code change.
    volleyball_keys = sorted(k for k in active if k and k.startswith("volleyball_"))[:MAX_VOLLEY_COMPETITIONS]

    football_today = discover_competitions(active, FOOTBALL_KEYS, start_utc, end_utc)
    volleyball_today = discover_competitions(active, volleyball_keys, start_utc, end_utc)

    credits_spent = 0
    latest_quota = quota

    football, credits_spent, latest_quota = paid_h2h_discovery(
        football_today, start_utc, end_utc, credits_spent, latest_quota
    )

    # Volley only spends quota if an actual volleyball competition and event exist today.
    volleyball, credits_spent, latest_quota = paid_h2h_discovery(
        volleyball_today, start_utc, end_utc, credits_spent, latest_quota
    )

    deep_targets = [d for d in football if d["favorite"]["discovery_price"] <= 1.80][:MAX_DEEP_FOOTBALL]

    for item in deep_targets:
        if credits_spent >= DAILY_CREDIT_CAP:
            break
        ev = item["event"]
        try:
            deep, q = request_json(
                f"/v4/sports/{item['sport_key']}/events/{ev['id']}/odds",
                {
                    "regions": DEEP_REGION,
                    "markets": "team_totals,alternate_team_totals",
                    "oddsFormat": "decimal",
                    "dateFormat": "iso",
                },
            )
        except RuntimeError as e:
            item["deep_error"] = str(e)
            print(f"Deep scan failed for {ev.get('id')}: {e}", file=sys.stderr)
            continue

        latest_quota = q
        credits_spent += q.get("last") or 0
        rows = priority_rows(market_rows(deep, item["favorite"]["team"]))
        item["team_total_rows"] = rows
        item["protective"] = choose_protective_team_market(rows)
        item["deep_region"] = DEEP_REGION

    lines = [
        f"🎯 **TheDonBet — scan {now_local.strftime('%d/%m/%Y')}**",
        f"Football: **{len(football)} match(s)** | Volley: **{len(volleyball)} match(s)** | coût: **{credits_spent} crédit(s)**",
    ]
    if latest_quota.get("remaining") is not None:
        lines.append(f"Quota API: **{latest_quota['remaining']} restant(s)** / **{latest_quota.get('used')} utilisé(s)**")

    if football:
        lines.append("\n**Présélection football — 1X2 utilisé uniquement en interne**")
        for item in football[:MAX_ALERTS]:
            ev = item["event"]
            team = item["favorite"]["team"]
            lines.append(
                f"⚽ **{item['sport_title']}** — {format_time(ev.get('commence_time', ''))} — "
                f"{ev.get('home_team')} vs {ev.get('away_team')} | équipe à analyser: **{team}**"
            )
            rows = item.get("team_total_rows")
            if rows:
                compact = " | ".join(format_team_line(r, team) for r in rows)
                lines.append(f"↳ buts équipe API ({item.get('deep_region', '?')}): {compact}")
                p = item.get("protective")
                if p:
                    lines.append(f"↳ 🛡️ piste protectrice: **{format_team_line(p, team)}**")
            elif item in deep_targets:
                lines.append("↳ aucun marché team_totals retourné — contrôle Betano manuel requis")
            else:
                lines.append("↳ non approfondi pour préserver le quota")
    else:
        lines.append("\nAucun match football détecté dans les compétitions suivies.")

    lines.append("\n**Volley**")
    if volleyball:
        for item in volleyball[:8]:
            ev = item["event"]
            lines.append(
                f"🏐 **{item['sport_title']}** — {format_time(ev.get('commence_time', ''))} — "
                f"{ev.get('home_team')} vs {ev.get('away_team')} | favori interne: **{item['favorite']['team']}**"
            )
            lines.append("↳ contrôle Betano prioritaire: **+3,5 sets / -1,5 set / ML**, après validation best-of-5")
    else:
        lines.append(
            f"🏐 Aucun match volley disponible via l'API aujourd'hui. Clés volley actives détectées: **{len(volleyball_keys)}**."
        )

    lines.append("\nℹ️ Les cotes finales sont toujours validées sur Betano avant un ticket.")

    chunks, current = [], ""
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
        "scanner_version": 3,
        "credits_spent": credits_spent,
        "quota": latest_quota,
        "discovery_region": DISCOVERY_REGION,
        "deep_region": DEEP_REGION,
        "football_competitions_with_events": [x[0] for x in football_today],
        "volleyball_active_keys": volleyball_keys,
        "volleyball_competitions_with_events": [x[0] for x in volleyball_today],
        "football_candidates": [
            {
                "sport_key": d["sport_key"],
                "sport_title": d["sport_title"],
                "event_id": d["event"].get("id"),
                "commence_time": d["event"].get("commence_time"),
                "home_team": d["event"].get("home_team"),
                "away_team": d["event"].get("away_team"),
                "team_to_analyse": d["favorite"]["team"],
                "discovery_h2h_internal": d["favorite"],
                "team_total_rows": d.get("team_total_rows", []),
                "protective": d.get("protective"),
                "deep_scanned": d in deep_targets,
                "deep_error": d.get("deep_error"),
            }
            for d in football[:MAX_ALERTS]
        ],
        "volleyball_candidates": [
            {
                "sport_key": d["sport_key"],
                "sport_title": d["sport_title"],
                "event_id": d["event"].get("id"),
                "commence_time": d["event"].get("commence_time"),
                "home_team": d["event"].get("home_team"),
                "away_team": d["event"].get("away_team"),
                "favorite_internal": d["favorite"],
                "manual_markets_to_check": ["over_3.5_sets", "set_handicap_-1.5", "moneyline"],
            }
            for d in volleyball[:8]
        ],
    }

    with open("data/scanner_results.json", "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)

    print(json.dumps(output, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())