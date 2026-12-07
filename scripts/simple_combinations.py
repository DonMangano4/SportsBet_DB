"""Daily scenario-first doubles/triples. Discovery is not publication approval."""
from itertools import combinations
from math import prod
from datetime import datetime
from zoneinfo import ZoneInfo

# Validation gates (method v2, STANDARD level). A leg is "validated" only if EVERY one of these
# holds; anything else is never proposed as part of a combination.
MIN_EDGE=0.03          # A - B, in probability points
MIN_EV=0.03            # A * odds - 1
MIN_CONTEXT=0.75       # context confidence
MIN_HISTORY=10         # recent matches required for each team

def leg_validation_failures(c, home_n, away_n):
    """Return the list of reasons a candidate is NOT validated (empty list = validated)."""
    reasons=[]
    if _num(c.get("model_probability")) is None: reasons.append("MODEL_PROBABILITY_MISSING")
    if _num(c.get("market_prob_devig")) is None: reasons.append("MARKET_PROBABILITY_MISSING")
    edge=_num(c.get("edge")); ev=_num(c.get("ev"))
    if edge is None or edge<MIN_EDGE: reasons.append("EDGE_BELOW_MIN")
    if ev is None or ev<MIN_EV: reasons.append("EV_BELOW_MIN")
    if (_num(c.get("context_confidence")) or 0)<MIN_CONTEXT: reasons.append("CONTEXT_CONFIDENCE_LOW")
    if home_n<MIN_HISTORY or away_n<MIN_HISTORY: reasons.append("HISTORY_INCOMPLETE")
    if c.get("status")!="BET": reasons.append("STATUS_NOT_BET")
    return reasons

def candidate_validated(c, fixtures_by_event):
    """True only if the candidate passes every gate (same rule as combination legs)."""
    f=fixtures_by_event.get(str(c.get("event_id")),{})
    if c.get("sport")=="volleyball": home_n=away_n=MIN_HISTORY   # no last-10 feed for volleyball
    else: home_n=len(f.get("last10_home") or []); away_n=len(f.get("last10_away") or [])
    return not leg_validation_failures(c,home_n,away_n)

def _num(value):
    """Finite float or None (scan output may contain None/NaN for missing A/B values)."""
    try:
        number=float(value)
    except (TypeError,ValueError):
        return None
    return number if number==number and number not in (float("inf"),float("-inf")) else None

def _ev_key(item):
    """Sort key placing candidates with a measured EV above those without one."""
    ev=item.get("ev")
    return (ev is not None, ev if ev is not None else 0.0)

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
        failures=leg_validation_failures(c,len(home),len(away))
        evidence=not failures
        pool.append({"event_id":str(c.get("event_id")),"match":c.get("match"),
          "family":fam,"team":c.get("team"),"line":line,"odds":round(odds,3),
          "probability":p,"edge":_num(c.get("edge")),"ev":_num(c.get("ev")),
          "last10_home":len(home),"last10_away":len(away),
          "validated":bool(evidence),"validation_failures":failures,"source":"PropLine reference; user executes on Betano"})
    # Only one selection per match, no inflated EV outliers, no forced extra leg.
    # Method priority is VALUE > reliability: rank by EV (A*odds-1), then by probability.
    # Never prefer a leg merely because its price sits near a "comfortable" odds level.
    pool.sort(key=lambda c:(c["validated"],_ev_key(c),c["probability"]),reverse=True)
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
                "model_joint_ev_independence_assumption":round(price*probability-1,4),
                "all_evidence_validated":validated,"status":"AUDIT_READY" if validated else "DISCOVERY_ONLY",
                "betano_execution_by_user":True})
    output.sort(key=lambda z:(z["all_evidence_validated"],z["model_joint_ev_independence_assumption"],-len(z["legs"])),reverse=True)
    # No random combinations: a combination is listed ONLY if every leg is validated.
    validated_only=[x for x in output if x["all_evidence_validated"]]
    for item in validated_only: item["status"]="VALIDATED"
    hidden=len(output)-len(validated_only)
    daily_ticket=_pick_daily_ticket(output,validated_only)
    return {"date":date,"policy":"SIMPLE_SCENARIOS_FIRST","odds_target":[min_odds,max_odds],
      "no_forced_ticket":True,"publication_allowed":False,
      "candidates_considered":len(pool),"distinct_fixtures_considered":len({x["event_id"] for x in pool}),
      "combinations_in_range":len(output),
      "validated_combinations":len(validated_only),
      "unvalidated_combinations_hidden":hidden,
      "verdict":"COMBO_AVAILABLE" if validated_only else "NO_BET",
      "no_bet_reason":None if validated_only else "NO_FULLY_VALIDATED_COMBINATION",
      "daily_ticket":daily_ticket,
      "top_combinations":validated_only[:20]}

def _pick_daily_ticket(output, validated_only):
    """One labelled ticket per day, or an explicit 'no ticket' day.

    VALIDATED: every leg passes all gates (best joint EV first).
    BEST_EFFORT_UNVALIDATED: no fully validated combination exists; offer the least weak one,
    clearly labelled, only if every leg is modelled (p>=72%) and the joint EV is positive.
    NO_TICKET: nothing defensible -> an honest day off, never a padded ticket."""
    if validated_only:
        return {"tier":"VALIDATED","combination":validated_only[0],"stake_advice":"mise normale"}
    candidates=[x for x in output if x["model_joint_ev_independence_assumption"]>0]
    if not candidates:
        return {"tier":"NO_TICKET","combination":None,"reason":"Aucune combinaison modélisée à EV positive dans la plage de cotes."}
    candidates.sort(key=lambda x:(sum(1 for l in x["legs"] if l["validated"]),
                                  x["model_joint_ev_independence_assumption"]),reverse=True)
    best=dict(candidates[0]); best["status"]="BEST_EFFORT_UNVALIDATED"
    return {"tier":"BEST_EFFORT_UNVALIDATED","combination":best,"stake_advice":"mise réduite",
            "warning":"Non validé : au moins une jambe ne passe pas tous les contrôles."}

def build_daily_shortlist(candidates, fixtures, date, size=6):
    """Multi-sport shortlist: raw prices, transparent evidence gates, no auto-bet."""
    lookup={(f.get("sport"),str(f.get("event_id"))):f for f in fixtures}
    now=datetime.now(ZoneInfo("Europe/Brussels"))
    pool=[]; seen=set()
    for c in candidates:
        sport=c.get("sport"); family=c.get("family")
        if sport not in ("football","volleyball"):continue
        try:
            line=float(c.get("line")); odds=float(c.get("ref"))
        except (TypeError,ValueError):continue
        if not 1.10<=odds<=2.30:continue
        goals=(sport=="football" and str(c.get("side","")).lower()=="over" and
               ((family=="team_goals" and line in (0.5,1.5)) or
                (family=="match_goals" and line==1.5)))
        cards=(sport=="football" and family in ("match_cards","team_cards") and
               str(c.get("side","")).lower()=="over" and line>0)
        volley=(sport=="volleyball" and family=="set_handicap" and abs(line)==1.5)
        if not (goals or cards or volley):continue
        f=lookup.get((sport,str(c.get("event_id"))))
        if not f:continue
        try:
            start=datetime.fromisoformat(str(f["commence_time"]).replace("Z","+00:00"))
            if start.astimezone(ZoneInfo("Europe/Brussels"))<=now:continue
        except (ValueError,TypeError,KeyError):continue
        identity=(sport,str(c.get("event_id")),family,str(c.get("team")),line,str(c.get("side")))
        if identity in seen:continue
        seen.add(identity)
        home=f.get("last10_home") or []; away=f.get("last10_away") or []
        # Never pad the daily shortlist with matches lacking basic evidence.
        if goals and min(len(home),len(away))<4:continue
        ref=f.get("referee") or {}
        referee_confirmed=ref.get("status")=="CONFIRMED"
        set_verified=(f.get("coverage") or {}).get("volley_score_units")=="VERIFIED_SETS"
        history_complete=len(home)>=10 and len(away)>=10
        # A numeric model output alone cannot replace lineups, opponent strength or referee review.
        model_ready=(c.get("model_probability") is not None and
                     c.get("market_prob_devig") is not None and
                     (c.get("context_confidence") or 0)>=0.75 and
                     c.get("status")=="BET")
        if cards and not referee_confirmed:continue
        if volley and not set_verified:continue
        reasons=[]
        if not history_complete:reasons.append("historique inférieur à 10 matchs par équipe")
        if cards:reasons.append("arbitre confirmé; profils cartons et contexte à vérifier")
        if volley:reasons.append("sets vérifiés; lieu, niveau adverse et effectifs à vérifier")
        if goals:reasons.append("absences, force des adversaires et domicile/extérieur à vérifier")
        if not model_ready:reasons.append("modèle indépendant / comparaison de value incomplets")
        pool.append({"event_id":str(c.get("event_id")),"sport":sport,
            "match":c.get("match") or f.get("home","")+" - "+f.get("away",""),
            "league":f.get("league"),"kickoff":f.get("commence_time"),
            "family":family,"team":c.get("team"),"side":c.get("side"),"line":line,
            "raw_propline_odds":round(odds,3),"edge":_num(c.get("edge")),"ev":_num(c.get("ev")),
            "model_probability":_num(c.get("model_probability")),
            "market_probability":_num(c.get("market_prob_devig")),
            "home_history":len(home),
            "away_history":len(away),"referee":ref.get("name") if cards else None,
            "validated":bool(model_ready and history_complete),
            "independent_analysis_complete":False,"status":"REVIEW_REQUIRED",
            "reasons":reasons,"_model_ready":model_ready,
            "_history_complete":history_complete})
    # Evidence first (history, model coverage), then the best measured EV; the family
    # priority only breaks ties between candidates without a measured EV.
    def rank(x):
        family=x["family"]
        priority=0 if family=="team_goals" and x["line"]==0.5 else (1 if family=="match_goals" else 2)
        return (not x["_history_complete"],not x["_model_ready"],x["ev"] is None,
                -(x["ev"] or 0.0),priority,x["match"])
    pool.sort(key=rank)
    selected=[];events=set()
    # Reserve exposure to each available sport/market family before filling remaining slots.
    for group in ("team_goals","match_goals","set_handicap","match_cards","team_cards"):
        for item in pool:
            key=(item["sport"],item["event_id"])
            if item["family"]==group and key not in events:
                selected.append(item);events.add(key);break
    for item in pool:
        key=(item["sport"],item["event_id"])
        if len(selected)>=size:break
        if key in events:continue
        selected.append(item);events.add(key)
    selected=selected[:size]
    for item in selected:
        item.pop("_model_ready");item.pop("_history_complete")
    return {"date":date,"target_size":[4,6],"available":len(selected),
        "status":"REVIEW_REQUIRED","publication_allowed":False,"not_a_ticket":True,
        "selections":selected,
        "note":"Suivi uniquement : ces picks ne sont PAS des paris recommandés. « validated » = A indépendant, B dévigé, edge/EV et 10 matchs par équipe réunis. Cartons seulement après arbitre confirmé; volley après scores en sets vérifiés."}
