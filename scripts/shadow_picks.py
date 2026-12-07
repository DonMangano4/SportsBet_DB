"""Export the picks the method *would* have played, for paper-trading statistics.

Only tickets that were actually played are stored in the database, which yields a few
dozen legs. Tracking the whole daily shortlist (plus the scan's BET/WATCH candidates)
gives the sample size needed to tell skill from variance. Nothing here places a bet.
"""
from __future__ import annotations

import math

# Labels must match what lib/leg-stats.ts groups on (marketFamily).
MARKET_LABEL = {
    "team_goals": "Buts équipe",
    "match_goals": "Buts match",
    "team_cards": "Cartons équipe",
    "match_cards": "Cartons match",
    "set_handicap": "Handicap sets",
}
MAX_CANDIDATES_PER_DAY = 60


def _num(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _direction(family, side):
    if family == "set_handicap":
        return "Pour"
    return {"over": "Plus de", "under": "Moins de"}.get(str(side or "").strip().lower())


def _label(family, team, direction, line):
    shown = f"{line:g}"
    if family == "team_goals":
        return f"{team or 'Équipe'} — {direction or '?'} {shown} buts"
    if family == "match_goals":
        return f"{direction or '?'} {shown} buts dans le match"
    if family == "team_cards":
        return f"{team or 'Équipe'} — {direction or '?'} {shown} cartons"
    if family == "match_cards":
        return f"{direction or '?'} {shown} cartons dans le match"
    if family == "set_handicap":
        return f"{team or 'Équipe'} — handicap sets {line:+g}"
    return f"{family} {shown}"


def pick_key(date, sport, event_id, family, team, side, line):
    """Stable identity of a pick for one day, so re-running the scan never duplicates it."""
    return "|".join(str(x) for x in (date, sport, event_id, family, (team or "").strip().lower(),
                                     str(side or "").strip().lower(), f"{line:g}"))


def _to_pick(date, source, *, sport, league, event_id, match, family, team, side, line, odds,
             model_probability, market_probability, kickoff):
    if family not in MARKET_LABEL or line is None or odds is None or odds <= 1.0:
        return None
    direction = _direction(family, side)
    return {
        "pickKey": pick_key(date, sport, event_id, family, team, side, line),
        "pickDate": date, "source": source, "sport": sport, "league": league,
        "eventId": str(event_id), "eventName": match, "marketType": MARKET_LABEL[family],
        "direction": direction, "line": line,
        "selectionLabel": _label(family, team, direction, line), "odds": round(odds, 3),
        "modelProbability": model_probability, "marketProbability": market_probability,
        "kickoff": kickoff,
    }


def build_shadow_payload(shortlist, candidates, fixtures, date):
    """Return {"date", "picks": [...]} ready for POST /api/shadow-picks.

    Shortlist picks are tagged ``shortlist``; extra scan candidates with a measured model
    probability and status BET/WATCH are tagged ``scan``. A pick present in both stays
    ``shortlist``.
    """
    kickoff = {(f.get("sport"), str(f.get("event_id"))): f.get("commence_time") for f in fixtures or []}
    picks = {}
    for item in (shortlist or {}).get("selections", []):
        try:
            line = float(item["line"])
        except (KeyError, TypeError, ValueError):
            continue
        pick = _to_pick(date, "shortlist", sport=item.get("sport"), league=item.get("league"),
                        event_id=item.get("event_id"), match=item.get("match"), family=item.get("family"),
                        team=item.get("team"), side=item.get("side"), line=line,
                        odds=_num(item.get("raw_propline_odds")),
                        model_probability=_num(item.get("model_probability")),
                        market_probability=_num(item.get("market_probability")),
                        kickoff=item.get("kickoff"))
        if pick:
            picks[pick["pickKey"]] = pick
    extra = 0
    for c in candidates or []:
        if extra >= MAX_CANDIDATES_PER_DAY:
            break
        if c.get("status") not in ("BET", "WATCH") or _num(c.get("model_probability")) is None:
            continue
        try:
            line = float(c["line"])
        except (KeyError, TypeError, ValueError):
            continue
        pick = _to_pick(date, "scan", sport=c.get("sport"), league=c.get("league"),
                        event_id=c.get("event_id"), match=c.get("match"), family=c.get("family"),
                        team=c.get("team"), side=c.get("side"), line=line, odds=_num(c.get("ref")),
                        model_probability=_num(c.get("model_probability")),
                        market_probability=_num(c.get("market_prob_devig")),
                        kickoff=kickoff.get((c.get("sport"), str(c.get("event_id")))))
        if pick and pick["pickKey"] not in picks:
            picks[pick["pickKey"]] = pick
            extra += 1
    return {"date": date, "picks": list(picks.values())}
