"""Daily scenario-first doubles/triples. Discovery is not publication approval."""
from itertools import combinations
from math import prod
from datetime import datetime
from zoneinfo import ZoneInfo

def build_combinations(candidates, fixtures, date, min_odds=2.0, max_odds=2.6):
    lookup={str(f.get("event_id")):f for f in fixtures}
    now=datetime.now(ZoneInfo("Europe/Brussels"))
    pool=[]
    for c in candidates:
        if c.get("sport")!="football" or str(c.get("side","")).lower()!="over":continue
        try: line=float(c.get("line")); odds=float(c.get("ref"))
        except (TypeError,ValueError):continue
        fam=c.get("family")
        if not ((fam=="team_goals" and line in (0.5,1.5)) or (fam=="match_goals" and line==1.5)):continue
        if not 1.10<=odds<=2.30:continue
        f=lookup.get(str(c.get("event_id")),{})
        start=f.get("commence_time")
        try:
            dt=datetime.fromisoformat(str(start).replace("Z","+00:00"))
            if dt.astimezone(ZoneInfo("Europe/Brussels"))<=now:continue
        except (TypeError,ValueError):continue
        p=c.get("model_probability")
        if p is None:continue
        p=float(p)
        if p<0.72:continue
        # Require ten matches per side; a probability alone cannot qualify a bet.
        home=f.get("last10_home") or [];away=f.get("last10_away") or []
        complete=len(home)>=10 and len(away)>=10
        evidence=(c.get("market_prob_devig") is not None and
                  (c.get("context_confidence") or 0)>=0.75 and complete and
                  c.get("status")=="BET")
        pool.append({"event_id":str(c.get("event_id")),"match":c.get("match"),
          "family":fam,"team":c.get("team"),"line":line,"odds":round(odds,3),
          "probability":p,"last10_home":len(home),"last10_away":len(away),
          "validated":bool(evidence),"source":"PropLine reference; Betano verification required"})
    # Only one selection per match, no inflated EV outliers, no forced extra leg.
    pool.sort(key=lambda c:(c["validated"],c["probability"],-abs(c["odds"]-1.4)),reverse=True)
    # Do not truncate the entire slate to the same 65 familiar markets.
    # Retain the best three markets per fixture and expose coverage by league.
    by_event={}
    for item in pool:
        k=item['event_id']
        if len(by_event.get(k,[]))<3: by_event.setdefault(k,[]).append(item)
    pool=[item for group in by_event.values() for item in group]
    output=[]
    # Prevent runaway combinatorial explosion while retaining full fixture diversity.
    # Build on at most 100 distinct fixtures, not 65 individual odds rows.
    if len(by_event)>100:
        pool=[item for group in list(by_event.values())[:100] for item in group]
    for n in (2,3):
        for legs in combinations(pool,n):
            if len({l["event_id"] for l in legs})!=n:continue
            price=prod(l["odds"] for l in legs)
            if not min_odds<=price<=max_odds:continue
            probability=prod(l["probability"] for l in legs)
            validated=all(l["validated"] for l in legs)
            output.append({"legs":list(legs),"reference_odds":round(price,3),
                "model_joint_probability_independence_assumption":round(probability,4),
                "all_evidence_validated":validated,"status":"AUDIT_READY" if validated else "DISCOVERY_ONLY",
                "betano_check_required":True})
    output.sort(key=lambda z:(z["all_evidence_validated"],z["model_joint_probability_independence_assumption"],-len(z["legs"])),reverse=True)
    return {"date":date,"policy":"SIMPLE_SCENARIOS_FIRST","odds_target":[min_odds,max_odds],
      "no_forced_ticket":True,"publication_allowed":False,
      "candidates_considered":len(pool),"distinct_fixtures_considered":len({x["event_id"] for x in pool}),"combinations_in_range":len(output),
      "validated_combinations":sum(x["all_evidence_validated"] for x in output),
      "top_combinations":output[:20]}

def build_daily_shortlist(candidates, fixtures, date, size=6):
    """Four-to-six raw prices to inspect, never automatic betting approvals."""
    lookup={str(f.get("event_id")):f for f in fixtures}
    now=datetime.now(ZoneInfo("Europe/Brussels"))
    rows=[]
    seen=set()
    for c in candidates:
        if c.get("sport")!="football" or str(c.get("side","")).lower()!="over":
            continue
        family=c.get("family")
        try:
            line=float(c.get("line")); odds=float(c.get("ref"))
        except (TypeError,ValueError):
            continue
        if not ((family=="team_goals" and line in (0.5,1.5)) or
                (family=="match_goals" and line==1.5)):
            continue
        if not 1.10<=odds<=2.30:
            continue
        f=lookup.get(str(c.get("event_id")))
        if not f or f.get("sport")!="football":
            continue
        try:
            start=datetime.fromisoformat(str(f["commence_time"]).replace("Z","+00:00"))
            if start.astimezone(ZoneInfo("Europe/Brussels"))<=now:
                continue
        except (TypeError,ValueError,KeyError):
            continue
        identity=(str(c.get("event_id")),family,str(c.get("team")),line)
        if identity in seen:continue
        seen.add(identity)
        home=f.get("last10_home") or []
        away=f.get("last10_away") or []
        full=len(home)>=10 and len(away)>=10
        p=c.get("model_probability")
        confidence=c.get("context_confidence")
        independently_checked=(full and p is not None and
            confidence is not None and float(confidence)>=0.75 and
            c.get("status")=="BET" and c.get("market_prob_devig") is not None)
        rows.append({"event_id":str(c.get("event_id")),"match":c.get("match") or
                     f.get("home","")+" - "+f.get("away",""),
                     "league":f.get("league"),"kickoff":f.get("commence_time"),
                     "family":family,"team":c.get("team"),"line":line,
                     "raw_propline_odds":round(odds,3),
                     "home_history":len(home),"away_history":len(away),
                     "independent_analysis_complete":bool(independently_checked),
                     "status":"REVIEW_REQUIRED",
                     "reason":"Betano, absences, adversaires, domicile/extérieur et contexte à vérifier"})
    # Quality of coverage before price; no forced higher goal line.
    rows.sort(key=lambda x:(not x["independent_analysis_complete"],
                            -(min(x["home_history"],10)+min(x["away_history"],10)),
                            0 if x["family"]=="team_goals" and x["line"]==0.5 else
                            1 if x["family"]=="match_goals" else 2,
                            abs(x["raw_propline_odds"]-1.4),x["match"]))
    chosen=[];events=set()
    for item in rows:
        if item["event_id"] in events:continue
        chosen.append(item);events.add(item["event_id"])
        if len(chosen)==size:break
    return {"date":date,"target_size":[4,6],"available":len(chosen),
            "status":"REVIEW_REQUIRED","publication_allowed":False,
            "not_a_ticket":True,"selections":chosen,
            "note":"Prix PropLine bruts; aucune sélection automatiquement validée."}
