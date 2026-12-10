"""Message Discord du matin : 6-7 jambes du jour avec leur solidité, puis les combinés possibles.

Aucune décision automatique. Chaque jambe a un score de solidité (0-100) calculé de façon transparente,
et chaque combiné (2 à 3 jambes, cote totale 2,00-2,60, un seul pari par match) est noté d'après sa jambe la plus faible
et sa probabilité conjointe prudente. « Validé » = toutes les jambes passent les contrôles de la méthode ;
sinon c'est « non validé », avec mise réduite."""
from datetime import datetime
from itertools import combinations
from math import prod
from zoneinfo import ZoneInfo

from daily_brief import _facts, _team_goals, _label
from daily_preparation import key
from simple_combinations import candidate_validated, _num

LEG_ODDS=(1.20,1.50)        # fourchette des jambes (idéal 1,28-1,42 pour viser 2,00-2,60 en 2-3 jambes)
COMBO_ODDS=(2.00,2.60)
MAX_LEGS=3
SHOW_LEGS=7
SOLID=70; CORRECT=50
SUSPECT_EDGE=0.20

def tier(score):
    return "🟢 Solide" if score>=SOLID else "🟡 Correct" if score>=CORRECT else "🔴 Fragile"

def _lin(x,lo,hi,pts):
    """Interpolation linéaire bornée : 0 point à `lo`, `pts` points à `hi`."""
    return max(0.0,min(1.0,(x-lo)/(hi-lo)))*pts

def _eligible_market(c):
    sport,fam,side,line=c.get("sport"),c.get("family"),str(c.get("side","")).lower(),_num(c.get("line"))
    if line is None: return False
    if sport=="football" and side=="over":
        return (fam=="team_goals" and line in (0.5,1.5)) or (fam=="match_goals" and line in (1.5,2.5))
    return sport=="volleyball" and fam=="set_handicap" and abs(line)==1.5

def _hit_rate(c,fx):
    """(fréquence moyenne de réussite du scénario sur les derniers matchs, taille d'échantillon min) ou (None,0)."""
    fam,line,team=c.get("family"),_num(c.get("line")),c.get("team")
    home,away=fx.get("home"),fx.get("away")
    lh,la=fx.get("last10_home") or [],fx.get("last10_away") or []
    if fam=="team_goals" and team:
        mine_home=key(team)==key(home)
        mine=_team_goals(lh if mine_home else la,team); theirs=_team_goals(la if mine_home else lh,away if mine_home else home)
        need=int(line)+1
        rates=[(sum(s>=need for s,_ in mine),len(mine)),(sum(a>=need for _,a in theirs),len(theirs))]
    elif fam=="match_goals":
        need=int(line)+1
        rates=[]
        for name,events in ((home,lh),(away,la)):
            g=_team_goals(events,name); rates.append((sum(s+a>=need for s,a in g),len(g)))
    elif c.get("sport")=="volleyball":
        prof=fx.get("volley_handicap_profiles") or {}
        mine=prof.get("home_form" if key(team)==key(home) else "away_form") or {}
        n=mine.get("sample_size") or 0
        hits=mine.get("minus_1_5_covers") if line<0 else mine.get("plus_1_5_covers")
        rates=[(hits or 0,n)]
    else: return None,0
    rates=[(h,n) for h,n in rates if n]
    if not rates: return None,0
    return sum(h/n for h,n in rates)/len(rates),min(n for _,n in rates)

def leg_solidity(c,fx):
    """Score 0-100 + détail. Prudent : on prend la plus basse des deux probabilités (modèle, marché)."""
    model=_num(c.get("model_probability")); market=_num(c.get("market_prob_devig"))
    if model is None: return None
    p_cons=min(model,market) if market is not None else model*0.95
    pts={"probabilité prudente":_lin(p_cons,0.60,0.85,50)}
    gap=abs(model-market) if market is not None else None
    pts["accord modèle/marché"]=0 if gap is None else 15 if gap<=0.05 else 8 if gap<=0.10 else 0
    rate,n=_hit_rate(c,fx)
    pts["forme récente"]=0 if rate is None or n<5 else _lin(rate,0.60,0.90,25)*(1 if n>=10 else 0.6)
    lh,la=fx.get("last10_home") or [],fx.get("last10_away") or []
    pts["historique"]=10 if min(len(lh),len(la))>=10 else 5 if min(len(lh),len(la))>=5 else 0
    pts["source"]=(3 if (c.get("books") or 0)>=2 else 0)+(2 if str(c.get("A_source","")).startswith("A1") else 0)
    score=sum(pts.values())
    edge=_num(c.get("edge"))
    suspect=edge is not None and edge>SUSPECT_EDGE
    if suspect: score=min(score,45)           # un écart énorme avec le marché est presque toujours une erreur
    return {"score":round(min(100,score)),"p_cons":p_cons,"model":model,"market":market,"suspect":suspect,"hit_rate":rate,"sample":n}

def _kickoff(fx):
    try:
        return datetime.fromisoformat(str(fx["commence_time"]).replace("Z","+00:00")).astimezone(ZoneInfo("Europe/Brussels"))
    except (KeyError,TypeError,ValueError): return None

NOT_CROSSED_CAP=55

def cross_check(leg, schedule, covered=None):
    """Croise une jambe avec la liste du jour d'API-Sports. schedule vide/None (pas de clé, erreur) => aucun changement.
    Match introuvable => non croisé : solidité plafonnée et jambe non validée (le match n'est pas confirmé par une 2e source)."""
    if not schedule: return leg
    from daily_results import team_match
    sport={"volleyball":"volleyball"}.get(leg.get("sport"),"football")
    if covered is not None and sport not in covered: return leg   # liste de ce sport illisible : on ne conclut rien
    for g in schedule:
        if g.get("sport")!=sport: continue
        h,a=leg.get("home") or "",leg.get("away") or ""
        if (team_match(h,g["home"]) and team_match(a,g["away"])) or (team_match(h,g["away"]) and team_match(a,g["home"])):
            leg["crossed"]=True; leg["league_api"]=f"{g.get('country','')} · {g.get('league','')}".strip(" ·"); return leg
    leg["crossed"]=False; leg["score"]=min(leg["score"],NOT_CROSSED_CAP); leg["validated"]=False
    return leg

def build_digest(candidates, fixtures, date, now=None, schedule=None, covered=None):
    now=now or datetime.now(ZoneInfo("Europe/Brussels"))
    lookup={(f["sport"],str(f["event_id"])):f for f in fixtures}
    best={}
    for c in candidates:
        if not _eligible_market(c): continue
        fx=lookup.get((c.get("sport"),str(c.get("event_id"))))
        if not fx or fx.get("eligibility")!="PREMATCH": continue
        odds=_num(c.get("ref"))
        if odds is None or not LEG_ODDS[0]<=odds<=LEG_ODDS[1]: continue
        ko=_kickoff(fx)
        if ko is not None and ko<=now: continue
        sol=leg_solidity(c,fx)
        if sol is None: continue
        validated=candidate_validated(c,{str(c.get("event_id")):fx})
        facts=_facts(c,fx)
        leg={"event_id":str(c.get("event_id")),"sport":c.get("sport"),"match":c.get("match") or f"{fx.get('home')} - {fx.get('away')}",
             "label":_label(c),"odds":odds,"kickoff":ko.strftime("%H:%M") if ko else "?","validated":validated,
             "facts":facts,"A_source":c.get("A_source"),**sol,
             # Identité complète de la ligne : sert à enregistrer le pick, le régler et relever sa cote de clôture.
             "family":c.get("family"),"team":c.get("team"),"line":_num(c.get("line")),"league":c.get("league") or fx.get("league"),
             "home":fx.get("home"),"away":fx.get("away"),"kickoff_iso":str(fx.get("commence_time") or ""),
             "ref":{"sk":fx.get("provider_sport"),"market":c.get("market"),"team":c.get("team"),"market_description":c.get("market_description"),
                    "side":c.get("side"),"line":c.get("line")}}
        cross_check(leg,schedule,covered)
        k=leg["event_id"]
        if k not in best or (validated,leg["score"])>(best[k]["validated"],best[k]["score"]): best[k]=leg   # un seul pari par match
    legs=sorted(best.values(),key=lambda l:(l["validated"],l["score"],l["p_cons"]),reverse=True)
    top=legs[:SHOW_LEGS]
    combos=[]
    for n in range(2,MAX_LEGS+1):
        for group in combinations(legs[:16],n):
            price=prod(l["odds"] for l in group)
            if not COMBO_ODDS[0]<=price<=COMBO_ODDS[1]: continue
            joint=prod(l["p_cons"] for l in group)
            weakest=min(l["score"] for l in group)
            mean=sum(l["score"] for l in group)/n
            combo_score=round(0.6*weakest+0.4*mean)
            combos.append({"legs":list(group),"odds":round(price,2),"joint_probability":round(joint,3),
                           "fair_odds":round(1/joint,2),"score":combo_score,"weakest":weakest,
                           "validated":all(l["validated"] for l in group)})
    combos.sort(key=lambda x:(x["validated"],x["score"],x["joint_probability"]),reverse=True)
    return {"date":date,"legs":top,"all_legs":legs,"legs_total":len(legs),"combos":combos[:3],"combos_total":len(combos)}

def _pct(x): return "n/d" if x is None else f"{x:.0%}"

def render_digest(d):
    out=[f"☀️ **MATCHLENS — {d['date']}** · {d['legs_total']} jambe(s) analysée(s) entre {LEG_ODDS[0]:.2f} et {LEG_ODDS[1]:.2f}"]
    if not d["legs"]:
        out.append("🛑 **Jour sans** : aucune jambe analysée dans la fourchette. On ne force rien.")
        return "\n".join(out)
    out.append("\n**Les jambes du jour** (triées par solidité)")
    for i,l in enumerate(d["legs"],1):
        tag="✅" if l["validated"] else "⚠️"
        out.append(f"{i}. {tier(l['score'])} {l['score']}/100 {tag} · **{l['match']}** ({l['kickoff']}) — {l['label']} @{l['odds']:.2f} · modèle {_pct(l['model'])} / marché {_pct(l['market'])}")
        if l.get("crossed") is False: out.append("   ↳ ⚠️ non croisé : match absent de la liste API-Sports du jour (solidité plafonnée, non validé)")
        elif l.get("crossed"): out.append(f"   ↳ ✔ confirmé API-Sports ({l['league_api']})")
        if l["facts"]: out.append(f"   ↳ {l['facts'][0]}")
        if l["suspect"]: out.append("   ↳ ⚠️ écart énorme avec le marché : probablement une erreur de modèle")
    out.append("\n**Combinés possibles** (2-3 jambes, 2,00–2,60, un seul pari par match)")
    if not d["combos"]:
        out.append("• Aucun combiné dans la fourchette avec ces jambes : jour sans plutôt que forcer.")
    for c in d["combos"]:
        names=" + ".join(f"#{d['legs'].index(l)+1 if l in d['legs'] else '·'} {l['label']} @{l['odds']:.2f}" for l in c["legs"])
        status="✅ VALIDÉ — mise normale" if c["validated"] else "⚠️ NON VALIDÉ — mise réduite"
        weak=min(c["legs"],key=lambda l:l["score"])
        out.append(f"• **@{c['odds']:.2f}** {tier(c['score'])} {c['score']}/100 · {status}\n   {names}\n   ↳ réussite prudente ≈ {c['joint_probability']:.0%} (cote juste {c['fair_odds']:.2f}) · maillon faible : {weak['match']} ({weak['score']}/100)")
    out.append("\nSolidité = probabilité prudente (min modèle/marché) + accord modèle/marché + forme récente + historique + sources. Elle ne remplace pas la vérification des compositions ~1 h avant le coup d'envoi.")
    return "\n".join(out)
