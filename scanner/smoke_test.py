#!/usr/bin/env python3
"""Zero-credit connectivity test for TheDonBet scanner.

Checks:
- ODDS_API_KEY can call The Odds API /v4/sports endpoint (free, no quota cost)
- DISCORD_WEBHOOK can post to the Discord channel

No betting odds endpoint is called here, so this smoke test should consume 0 credits.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

SPORTS_URL = "https://api.the-odds-api.com/v4/sports/?apiKey={api_key}"


def http_json(url: str, *, method: str = "GET", payload: dict | None = None) -> tuple[object, dict[str, str]]:
    data = None
    headers = {"User-Agent": "TheDonBet-Scanner/1.0"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"

    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(request, timeout=30) as response:
        raw = response.read().decode("utf-8")
        response_headers = {k.lower(): v for k, v in response.headers.items()}
        if not raw:
            return {}, response_headers
        try:
            return json.loads(raw), response_headers
        except json.JSONDecodeError:
            return {"raw": raw}, response_headers


def main() -> int:
    api_key = os.environ.get("ODDS_API_KEY", "").strip()
    discord_webhook = os.environ.get("DISCORD_WEBHOOK", "").strip()

    missing = [
        name
        for name, value in (("ODDS_API_KEY", api_key), ("DISCORD_WEBHOOK", discord_webhook))
        if not value
    ]
    if missing:
        print(f"Missing GitHub secret(s): {', '.join(missing)}", file=sys.stderr)
        return 2

    try:
        sports, headers = http_json(SPORTS_URL.format(api_key=api_key))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        print(f"The Odds API HTTP {exc.code}: {body}", file=sys.stderr)
        return 3
    except Exception as exc:
        print(f"The Odds API connection failed: {exc}", file=sys.stderr)
        return 3

    if not isinstance(sports, list):
        print(f"Unexpected /sports response: {sports!r}", file=sys.stderr)
        return 4

    groups: dict[str, int] = {}
    for sport in sports:
        if isinstance(sport, dict):
            group = str(sport.get("group", "Other"))
            groups[group] = groups.get(group, 0) + 1

    wanted = {"Soccer", "Basketball", "Volleyball"}
    relevant = {k: v for k, v in sorted(groups.items()) if k in wanted}
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    remaining = headers.get("x-requests-remaining", "non débité sur /sports")
    used = headers.get("x-requests-used", "non communiqué")
    last = headers.get("x-requests-last", "0")

    lines = [
        "✅ **TheDonBet — connexion OK**",
        f"🕒 {now}",
        "",
        f"The Odds API répond correctement : **{len(sports)} sports/compétitions actifs**.",
        f"Sports ciblés détectés : **{relevant or 'à détecter selon la saison'}**",
        "",
        f"Quota API — restant: **{remaining}** | utilisé: **{used}** | coût du dernier appel: **{last}**",
        "🔒 Test effectué via `/v4/sports` : **0 crédit d’odds volontairement consommé**.",
        "",
        "Étape suivante : scanner léger Football + Volley + Basket, puis analyse approfondie uniquement sur les meilleurs candidats.",
    ]

    try:
        http_json(discord_webhook, method="POST", payload={"content": "\n".join(lines)})
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        print(f"Discord HTTP {exc.code}: {body}", file=sys.stderr)
        return 5
    except Exception as exc:
        print(f"Discord post failed: {exc}", file=sys.stderr)
        return 5

    print("Smoke test OK: The Odds API + Discord are connected.")
    print(f"Active sports returned: {len(sports)}")
    print(f"Relevant groups: {relevant}")
    print(f"Quota headers: remaining={remaining}, used={used}, last={last}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
