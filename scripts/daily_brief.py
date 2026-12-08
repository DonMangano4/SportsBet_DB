"""Briefing du jour : combien de matchs, et pour chaque marché des FAITS (10 derniers matchs) à côté des chiffres du modèle.

Aucune décision automatique : le briefing montre les faits, le verdict validé/non validé et un choix du jour
uniquement parmi les candidats validés. Tout est calculé à partir des données déjà collectées par le scan."""
from daily_preparation import key
from simple_combinations import candidate_validated, _num

MARKETS=[("team_over_1_5","⭐ +1,5 BUT ÉQUIPE"),("match_over_1_5","⚽ +1,5 BUTS MATCH"),
         ("cards","🟨 CARTONS"),("volley_set_handicap","🏐 HANDICAP SETS VOLLEY")]
PER_MARKET=3
VALUE_PER_MATCH=3
SUSPECT_EDGE=0.20   # un écart modèle/marché supérieur à 20 points est presque toujours une erreur, pas une aubaine

def _label(c):
    line=_num(c.get("line")); fam=c.get("family"); side=str(c.get("side","")).lower()
    shown="?" if line is None else f"{line:g}".replace(".",",")
    who=c.get("team") or ("Match" if fam in ("match_goals","match_cards") else "?")
    if fam=="set_handicap": return f"{who} handicap {shown}"
    word="+" if side=="over" else "-" if side=="under" else ""
    unit="cartons" if fam in ("match_cards","team_cards") else "buts"
    return f"{who} {word}{shown} {unit}"

def _market_key(c):
    fam,sport,side,line=c.get("family"),c.get("sport"),str(c.get("side","")).lower(),_num(c.get("line"))
    if sport=="football" and fam=="team_goals" and side=="over" and line==1.5: return "team_over_1_5"
    if sport=="football" and fam=="match_goals" and side=="over" and line==1.5: return "match_over_1_5"
    if sport=="football" and fam in ("match_cards","team_cards") and side=="over": return "cards"
    if sport=="volleyball" and fam=="set_handicap": return "volley_set_handicap"
    return None

def _team_goals(events, team):
    """(buts marqués, buts encaissés) par match où `team` a joué."""
    out=[]
    for e in events:
        if key(team) not in (key(e.get("home")),key(e.get("away"))): continue
        home=key(team)==key(e.get("home"))
        if e.get("hs") is None or e.get("as") is None: continue
        out.append((e["hs"],e["as"]) if home else (e["as"],e["hs"]))
    return out

def _freq(hits,n): return f"{hits}/{n}"

def _facts(c, fx):
    sport,fam=c.get("sport"),c.get("family"); line=_num(c.get("line")); team=c.get("team")
    home,away=fx.get("home"),fx.get("away")
    lh,la=fx.get("last10_home") or [],fx.get("last10_away") or []
    if fam=="team_goals" and team:
        events=lh if key(team)==key(home) else la
        opp_events=la if key(team)==key(home) else lh
        opp=away if key(team)==key(home) else home
        mine=_team_goals(events,team); theirs=_team_goals(opp_events,opp)
        need=int(line)+1
        return [f"{team} a marqué {need}+ but(s) dans {_freq(sum(s>=need for s,_ in mine),len(mine))} de ses derniers matchs",
                f"{opp} a encaissé {need}+ but(s) dans {_freq(sum(a>=need for _,a in theirs),len(theirs))} des siens"]
    if fam=="match_goals":
        facts=[]
        for name,events in ((home,lh),(away,la)):
            g=_team_goals(events,name)
            facts.append(f"{name} : {_freq(sum(s+a>=2 for s,a in g),len(g))} matchs à 2+ buts au total")
        return facts
    if fam in ("match_cards","team_cards"):
        facts=[]
        for name,events in ((home,lh),(away,la)):
            totals=[e["home_yellow"]+e["away_yellow"] for e in events if e.get("home_yellow") is not None and e.get("away_yellow") is not None]
            facts.append(f"{name} : {sum(totals)/len(totals):.1f} jaunes/match sur {len(totals)} matchs" if totals else f"{name} : cartons non collectés")
        ref=fx.get("referee") or {}
        facts.append(f"Arbitre confirmé : {ref['name']} — sa moyenne de cartons est à vérifier à la main" if ref.get("status")=="CONFIRMED"
                     else "Arbitre non confirmé officiellement : pas de pari cartons sans lui")
        return facts
    if sport=="volleyball" and line is not None and team:
        prof=fx.get("volley_handicap_profiles") or {}
        mine_home=key(team)==key(home)
        mine=prof.get("home_form" if mine_home else "away_form") or {}
        opp=prof.get("away_form" if mine_home else "home_form") or {}
        opp_name=away if mine_home else home
        facts=[]
        n=mine.get("sample_size") or 0
        hits=mine.get("minus_1_5_covers") if line<0 else mine.get("plus_1_5_covers")
        facts.append(f"{team} : handicap {line:+g} couvert dans {_freq(hits or 0,n)} de ses derniers matchs" if n else f"{team} : sets non vérifiés")
        m=opp.get("sample_size") or 0
        if m:
            # adversaire du pari : fréquence où il perd par 2 sets d'écart ou plus (si pari -1,5) / gagne ou perd d'un set (si +1,5)
            if line<0: facts.append(f"{opp_name} : a perdu par 2 sets d'écart ou plus dans {_freq(m-(opp.get('plus_1_5_covers') or 0),m)} de ses matchs")
            else: facts.append(f"{opp_name} : a gagné par 2 sets d'écart ou plus dans {_freq(opp.get('minus_1_5_covers') or 0,m)} de ses matchs")
        else: facts.append(f"{opp_name} : sets non vérifiés")
        return facts
    return []

def build_daily_brief(candidates, fixtures, date):
    prematch=[f for f in fixtures if f.get("eligibility")=="PREMATCH"]
    counts={"football":sum(f["sport"]=="football" for f in prematch),"volleyball":sum(f["sport"]=="volleyball" for f in prematch)}
    lookup={(f["sport"],str(f["event_id"])):f for f in fixtures}
    by_event={str(f["event_id"]):f for f in fixtures}
    sections={k:[] for k,_ in MARKETS}
    for c in candidates:
        mk=_market_key(c)
        fx=lookup.get((c.get("sport"),str(c.get("event_id"))))
        if not mk or not fx or fx.get("eligibility")!="PREMATCH": continue
        odds=_num(c.get("ref"))
        if odds is None: continue
        ok=candidate_validated(c,{str(c.get("event_id")):fx})
        sections[mk].append({"match":c.get("match") or f"{fx.get('home')} - {fx.get('away')}","team":c.get("team"),"line":_num(c.get("line")),
            "odds":odds,"model_probability":_num(c.get("model_probability")),"market_probability":_num(c.get("market_prob_devig")),
            "edge":_num(c.get("edge")),"ev":_num(c.get("ev")),"validated":ok,"facts":_facts(c,fx)})
    per_match={}
    for c in candidates:
        fx=lookup.get((c.get("sport"),str(c.get("event_id"))))
        if not fx or fx.get("eligibility")!="PREMATCH": continue
        entry=per_match.setdefault((fx["sport"],str(fx["event_id"])),{"match":f"{fx.get('home')} - {fx.get('away')}","sport":fx["sport"],
            "kickoff":fx.get("commence_time"),"odds_read":len(fx.get("odds_rows") or []),"candidates":0,"modelled":[]})
        entry["candidates"]+=1
        ev=_num(c.get("ev")); odds=_num(c.get("ref"))
        if ev is None or odds is None: continue
        edge=_num(c.get("edge"))
        entry["modelled"].append({"label":_label(c),"odds":odds,"ev":ev,"edge":edge,"books":c.get("books"),
            "validated":candidate_validated(c,{str(c.get("event_id")):fx}),
            "suspect":edge is not None and edge>SUSPECT_EDGE})
    for entry in per_match.values():
        entry["modelled"].sort(key=lambda r:r["ev"],reverse=True)
        entry["best"]=entry["modelled"][:VALUE_PER_MATCH]; entry["modelled_count"]=len(entry.pop("modelled"))
    for k in sections:
        sections[k].sort(key=lambda r:(r["validated"],r["ev"] is not None,r["ev"] or 0),reverse=True)
    validated=[r|{"market":k} for k,rows in sections.items() for r in rows if r["validated"]]
    validated.sort(key=lambda r:r["ev"] or 0,reverse=True)
    value_board=sorted(per_match.values(),key=lambda e:(e["kickoff"] or "",e["match"]))
    return {"date":date,"counts":counts,"value_by_match":value_board,"sections":{k:{"total":len(v),"validated":sum(r["validated"] for r in v),"top":v[:PER_MARKET]} for k,v in sections.items()},
            "choice_of_the_day":validated[0] if validated else None}

def _pct(x): return "n/d" if x is None else f"{x:.0%}"

def render_daily_brief(brief):
    lines=[f"📋 **BRIEFING DU {brief['date']}** — {brief['counts']['football']} match(s) de foot, {brief['counts']['volleyball']} de volley à venir."]
    for k,title in MARKETS:
        s=brief["sections"][k]
        lines.append(f"\n**{title}** — {s['total']} candidat(s), {s['validated']} validé(s)")
        if not s["top"]: lines.append("• Aucun candidat aujourd'hui"); continue
        for r in s["top"]:
            tag="✅" if r["validated"] else "⛔"
            who=f"{r['team']} " if r["team"] else ""
            ev="n/d" if r["ev"] is None else f"{r['ev']:+.0%}"
            lines.append(f"• {tag} {r['match']} — {who}@{r['odds']:.2f} · modèle {_pct(r['model_probability'])} vs marché {_pct(r['market_probability'])} · EV {ev}")
            lines.extend(f"   ↳ {fact}" for fact in r["facts"])
    lines.append("\n🔎 **MEILLEURE VALEUR PAR MATCH** (classée par EV ; seuls les marchés modélisés ont une valeur calculable)")
    for e in brief["value_by_match"]:
        lines.append(f"• **{e['match']}** — {e['odds_read']} cotes lues, {e['modelled_count']} évaluées")
        if not e["best"]: lines.append("   ↳ aucune cote évaluable"); continue
        for r in e["best"]:
            flags=[]
            if r["validated"]: flags.append("✅ validé")
            if r["suspect"]: flags.append("⚠️ écart > 20 pts : probablement une erreur de modèle ou de cote")
            if (r["books"] or 0)<2: flags.append("source unique")
            edge="n/d" if r["edge"] is None else f"{r['edge']*100:+.0f} pts"
            lines.append(f"   ↳ {r['label']} @{r['odds']:.2f} · EV {r['ev']:+.0%} · edge {edge}"+(" · "+" · ".join(flags) if flags else ""))
    c=brief["choice_of_the_day"]
    if c: lines.append(f"\n🎯 **CHOIX DU JOUR (validé)** : {c['match']} — {(c['team'] or '')} @{c['odds']:.2f} ({dict(MARKETS)[c['market']]})")
    else: lines.append("\n🎯 **CHOIX DU JOUR** : aucun candidat ne passe tous les contrôles aujourd'hui.")
    lines.append("Les faits sont descriptifs (10 derniers matchs) ; absences, enjeu et lieu restent à vérifier.")
    return "\n".join(lines)
