"""Lecture des marchés PropLine (partagée par le scan du matin et le relevé des cotes de clôture)."""
def dec(x):
    try:x=float(x)
    except:return None
    return 1+x/100 if x>0 else 1+100/abs(x) if x<0 else None

BOOK_PRIORITY = ('pinnacle', 'bet365')
def book_rank(key):
    return (BOOK_PRIORITY.index(key) if key in BOOK_PRIORITY else len(BOOK_PRIORITY), key)

def market_rows(payload, wanted):
    rows=[]
    for b in payload.get('bookmakers') or []:
        book=b.get('title') or b.get('key') or '?'
        book_key=str(b.get('key') or book).strip().lower()
        for m in b.get('markets') or []:
            mk=m.get('key','')
            if mk not in wanted: continue
            for o in m.get('outcomes') or []:
                price=dec(o.get('price'))
                if not price or price <= 1: continue
                rows.append({'market':mk,'team':m.get('team'),'market_description':m.get('description'),
                    'side':o.get('name'),'description':o.get('description'),'line':o.get('point'),
                    'odds':price,'book':book,'book_key':book_key})
    return rows

def summarize(rows):
    # Stable bookmaker priority, never selection by the highest price.
    markets={}
    for r in rows:
        k=(r['market'],r['team'],r['market_description'],r['line'])
        markets.setdefault(k,{}).setdefault(r['book_key'],{})[str(r['side']).lower()]=r
    out=[]
    for identity, books in markets.items():
        keys=sorted(books,key=book_rank)[:2]
        sides=sorted({side for key in keys for side in books[key]})
        for side in sides:
            selected=[books[key][side] for key in keys if side in books[key]]
            if not selected: continue
            r=selected[0]; prices=[v['odds'] for v in selected]; fair=[]
            for v in selected:
                opposite=[o for s,o in books[v['book_key']].items() if s!=side]
                # Only binary complementary outcomes can be de-vigged here.
                if len(opposite)==1 and {side,str(opposite[0]['side']).lower()}=={'over','under'}:
                    q=1/v['odds']; qo=1/opposite[0]['odds']; fair.append(q/(q+qo))
            out.append({k:r.get(k) for k in ('market','team','market_description','side','description','line')} | {
                'books':len(selected),'ref':sum(prices)/len(prices),'best':max(prices),
                'reference_method':'arithmetic_mean_max_2_books','reference_status':'TWO_BOOKS' if len(selected)==2 else 'SINGLE_BOOK',
                'bookmakers':[{'key':v['book_key'],'name':v['book'],'odds':v['odds']} for v in selected],
                'bookmaker_fallback':any(key not in BOOK_PRIORITY for key in keys),
                'devig_books':len(fair),'market_prob_devig':sum(fair)/len(fair) if fair else None,
                'betano_odds':None,'betano_ev':None,'execution_status':'BETANO_CHECK_REQUIRED'})
    return sorted(out,key=lambda x:(x['market'],str(x['team']),str(x['market_description']),str(x['line']),str(x['side'])))


def family(r,sport):
    if sport=='volleyball': return 'set_handicap'
    mk=str(r.get('market') or '').lower()
    if mk=='totals':
        desc=' '.join(str(r.get(x) or '') for x in ('team','market_description','description')).lower()
        if r.get('team') or 'team total' in desc: return 'team_goals'
        return 'match_goals'
    if mk in ('team_totals','team_total','team_totals_alternate','alternate_team_totals'): return 'team_goals'
    if mk=='total_cards': return 'match_cards'
    if mk in ('team_cards','team_total_cards'): return 'team_cards'
    return None
