import json, os, urllib.request, urllib.error, urllib.parse
from datetime import datetime, timedelta
import csv, io, math, re, unicodedata, collections, time
from zoneinfo import ZoneInfo
from daily_preparation import day_window, build_preparation, write_preparation, football_data_history, openligadb_history

TZ=ZoneInfo('Europe/Brussels'); now=datetime.now(TZ)
manual=os.environ.get('GH_EVENT_NAME') in ('workflow_dispatch','push')
# GitHub cron controls normal schedule timing. Do not re-check wall-clock hour here:
# reruns of scheduled jobs happen later and must still execute the scan.
KEY=os.environ['PROPLINE_KEY'].strip()
send_discord=os.environ.get('GH_EVENT_NAME')=='schedule' or os.environ.get('SEND_DISCORD','').lower()=='true'
HOOK=os.environ.get('DISCORD_WEBHOOK','').strip() if send_discord else ''
BASE='https://api.prop-line.com/v1'
def get(path):
    for attempt in range(3):
        req=urllib.request.Request(BASE+path,headers={'X-API-Key':KEY,'User-Agent':'SportsBet_DB/AB-1.2'})
        try:
            with urllib.request.urlopen(req,timeout=35) as r:return json.loads(r.read())
        except urllib.error.HTTPError as ex:
            if ex.code not in (429,500,502,503,504) or attempt==2: raise
            delay=min(8.0,1.5*(2**attempt))
            if ex.code==429:
                try: delay=max(delay,min(12.0,float(ex.headers.get('Retry-After','0'))))
                except (TypeError,ValueError): pass
            time.sleep(delay)
        except (TimeoutError,urllib.error.URLError):
            if attempt==2: raise
            time.sleep(1.5*(2**attempt))
def dec(x):
    try:x=float(x)
    except:return None
    return 1+x/100 if x>0 else 1+100/abs(x) if x<0 else None
def localdt(v):
    try:return datetime.fromisoformat(str(v).replace('Z','+00:00')).astimezone(TZ)
    except:return None
def localday(v):
    d=localdt(v)
    return d.date().isoformat() if d else str(v)[:10]
def post_summary(text):
    print(text)
    if not HOOK:return
    # Discord messages are limited to 2000 chars. Send complete ranked output
    # in chunks instead of silently truncating the later market families.
    lines=text.splitlines(); chunks=[]; cur=''
    for line in lines:
        add=line+'\n'
        if len(cur)+len(add)>1850 and cur:
            chunks.append(cur.rstrip()); cur=''
        cur+=add
    if cur.strip(): chunks.append(cur.rstrip())
    for chunk in chunks:
        data=json.dumps({'content':chunk}).encode()
        req=urllib.request.Request(HOOK,data=data,headers={'Content-Type':'application/json','User-Agent':'SportsBet_DB/AB-1.3'})
        try: urllib.request.urlopen(req,timeout=30).read()
        except urllib.error.HTTPError as e: print(f'Discord non-fatal HTTP {e.code}')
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

def pair_devig(rows):
    # B already averages probabilities de-vigged independently per bookmaker.
    return rows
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
def implied(o): return 1/o if o else None
def norm(s):
    s=unicodedata.normalize('NFKD',str(s or '')).encode('ascii','ignore').decode().lower()
    s=re.sub(r'\\b(fc|afc|cf|sc|club|calcio|football)\\b',' ',s)
    return re.sub(r'[^a-z0-9]','',s)
ALIASES={'espanyolbarcelona':'espanyol','atleticomadrid':'athmadrid','heartofmidlothian':'hearts','spvgggreutherfurth':'greutherfurth','1fcmagdeburg':'magdeburg','rasenballsportleipzig':'leipzig','rbleipzig':'leipzig'}
def tkey(s): return ALIASES.get(norm(s),norm(s))
FD_CODES=['E0','E1','E2','E3','SC0','D1','D2','I1','I2','SP1','SP2','F1','F2','N1','B1','P1','T1']
def load_fd():
    """Read cached Football-Data CSVs; fetch only on designated Mon/Thu refresh days.
    GitHub Actions restores the cache between daily runs. Never re-download daily.
    """
    from pathlib import Path
    cache=Path('data/cache/football-data')
    cache.mkdir(parents=True,exist_ok=True)
    allrows=[]
    refresh=os.environ.get('FD_REFRESH','').lower()=='true'
    # Cold start: an empty cache must never leave football without its independent A.
    if not refresh and not any(cache.glob('*.csv')):
        refresh=True
    # Cold-start only: fetch on a refresh run. Other days use existing cache.
    import time as _t
    _fd_deadline=_t.time()+150; _fd_fails=0
    for code in FD_CODES:
        for folder,sw in [('2627',1.0),('2526',0.72)]:
            file=cache / (folder+'_'+code+'.csv')
            if refresh and _t.time()<_fd_deadline and _fd_fails<4:
                try:
                    req=urllib.request.Request(
                        f'https://www.football-data.co.uk/mmz4281/{folder}/{code}.csv',
                        headers={'User-Agent':'SportsBet_DB/personal-research-1.0'})
                    with urllib.request.urlopen(req,timeout=10) as rr:
                        raw=rr.read().decode('utf-8-sig',errors='replace')
                    if 'HomeTeam' in raw and 'AwayTeam' in raw:
                        file.write_text(raw,encoding='utf-8')
                except Exception as ex:
                    _fd_fails+=1
                    print('FD refresh non-fatal',code,folder,ex)
            if not file.exists():continue
            try:
                for x in csv.DictReader(io.StringIO(file.read_text(encoding='utf-8-sig'))):
                    if x.get('HomeTeam') and x.get('AwayTeam') and x.get('FTHG') not in ('',None) and x.get('FTAG') not in ('',None):
                        x['_season_weight']=sw;x['_competition']=code;allrows.append(x)
            except Exception as ex:print('FD cache non-fatal',file,ex)
    print('FD cached rows:',len(allrows),'refresh:',refresh)
    return allrows
# A2 history cache: completed PropLine fixtures give independent current-cycle
# evidence for competitions absent from Football-Data (international/women/volley).
# It NEVER uses today's odds to manufacture A.
def load_prop_history(sports, days=180):
    hist=[]
    for ss in sports:
        sk=str(ss.get('key','')); ttl=str(ss.get('title') or sk).lower(); skl=sk.lower()
        if not (skl.startswith('soccer_') or 'soccer' in skl or 'soccer' in ttl or 'volleyball' in skl or 'volleyball' in ttl): continue
        try:
            done=get(f'/sports/{sk}/scores?daysFrom={days}')
            if isinstance(done,dict): done=done.get('data') or done.get('events') or []
            for e in done or []:
                if not e.get('completed'): continue
                scores=e.get('scores') or []
                sm={tkey(x.get('name')):x.get('score') for x in scores if isinstance(x,dict)}
                h=e.get('home_team'); a=e.get('away_team')
                try: hs=float(sm.get(tkey(h))); as_=float(sm.get(tkey(a)))
                except: continue
                hist.append({'sport':sk,'home':h,'away':a,'hs':hs,'as':as_,'time':e.get('commence_time')})
        except Exception as ex: errors.append(f'{sk}:history:{ex}')
    return hist
def api_football_history(name):
    # External independent A2 fallback via API-Football/RapidAPI when configured.
    # Secret is optional: no key => clean fallback to existing manual review.
    key=os.environ.get('API_FOOTBALL_KEY','').strip()
    if not key:return None
    try:
        q=urllib.parse.quote(str(name)); req=urllib.request.Request('https://v3.football.api-sports.io/teams?search='+q,headers={'x-apisports-key':key,'User-Agent':'SportsBet_DB/A2-2.0'})
        with urllib.request.urlopen(req,timeout=20) as rr: tj=json.loads(rr.read())
        resp=tj.get('response') or []
        if not resp:return None
        tid=resp[0]['team']['id']; req=urllib.request.Request(f'https://v3.football.api-sports.io/fixtures?team={tid}&last=12',headers={'x-apisports-key':key,'User-Agent':'SportsBet_DB/A2-2.0'})
        with urllib.request.urlopen(req,timeout=20) as rr: fj=json.loads(rr.read())
        vals=[]
        for e in fj.get('response') or []:
            if not e.get('fixture',{}).get('status',{}).get('short') in ('FT','AET','PEN'):continue
            teams=e.get('teams',{}); goals=e.get('goals',{}); home=teams.get('home',{}).get('id')==tid
            gf=goals.get('home') if home else goals.get('away'); ga=goals.get('away') if home else goals.get('home')
            if gf is not None and ga is not None: vals.append((float(gf),float(ga)))
        if len(vals)<4:return None
        ws=[.88**i for i in range(len(vals))]; sw=sum(ws)
        return {'n':len(vals),'gf':sum(w*v[0] for w,v in zip(ws,vals))/sw,'ga':sum(w*v[1] for w,v in zip(ws,vals))/sw,'source':'API-Football recent competitive results'}
    except Exception as ex:
        errors.append(f'api-football:{name}:{ex}'); return None
def a2_team_form(name,hist,sport_prefix=None,limit=12):
    target=tkey(name); vals=[]
    for e in sorted(hist,key=lambda x:str(x.get('time') or ''),reverse=True):
        if sport_prefix and not str(e.get('sport','')).startswith(sport_prefix): continue
        if tkey(e['home'])==target: vals.append((e['hs'],e['as']))
        elif tkey(e['away'])==target: vals.append((e['as'],e['hs']))
        if len(vals)>=limit: break
    if len(vals)<4:return None
    ws=[.88**i for i in range(len(vals))]; sw=sum(ws)
    return {'n':len(vals),'gf':sum(w*v[0] for w,v in zip(ws,vals))/sw,'ga':sum(w*v[1] for w,v in zip(ws,vals))/sw,'source':'PropLine completed current-cycle'}
def team_form(name,allrows):
    target=tkey(name); vals=[]
    for i,x in enumerate(reversed(allrows)):
        try:
            if tkey(x['HomeTeam'])==target: gf,ga=int(float(x['FTHG'])),int(float(x['FTAG']))
            elif tkey(x['AwayTeam'])==target: gf,ga=int(float(x['FTAG'])),int(float(x['FTHG']))
            else: continue
            vals.append((gf,ga,float(x['_season_weight'])))
            if len(vals)>=12: break
        except: pass
    if len(vals)<5:return None
    ws=[(.88**i)*v[2] for i,v in enumerate(vals)]; sw=sum(ws)
    return {'n':len(vals),'gf':sum(w*v[0] for w,v in zip(ws,vals))/sw,'ga':sum(w*v[1] for w,v in zip(ws,vals))/sw}
def pois_over(lam,line):
    k=int(float(line)+.5)
    return 1-sum(math.exp(-lam)*lam**i/math.factorial(i) for i in range(k))
def model_goal_probability(r,hf,af):
    if not hf or not af or r.get('line') is None:return None
    side=str(r.get('side','')).lower(); line=float(r['line'])
    if side not in ('over','under'):return None
    if r['family']=='match_goals':
        lam=max(.2,min(6.0,.5*(hf['gf']+af['ga'])+.5*(af['gf']+hf['ga'])))
    elif r['family']=='team_goals':
        desc=' '.join(str(r.get(x) or '') for x in ('team','market_description','description'))
        if tkey(r.get('team'))==tkey('') and not desc:return None
        ishome=tkey(hf.get('_name','')) in tkey(desc) if hf.get('_name') else False
        isaway=tkey(af.get('_name','')) in tkey(desc) if af.get('_name') else False
        if tkey(r.get('team'))==tkey(hf.get('_name','')): ishome=True
        if tkey(r.get('team'))==tkey(af.get('_name','')): isaway=True
        if ishome: lam=max(.15,min(4.5,.62*hf['gf']+.38*af['ga']))
        elif isaway: lam=max(.15,min(4.5,.62*af['gf']+.38*hf['ga']))
        else:return None
    else:return None
    p=pois_over(lam,line)
    return p if side=='over' else 1-p
window_start,window_end=day_window(os.environ.get('TARGET_DATE','').strip(),now)
today=window_start.date().isoformat(); football=[]; volley=[]; errors=[]; inventory=[]
def register_fixture(e,sport,league):
    rawtime=e.get('commence_time') or e.get('start_time')
    edt=localdt(rawtime)
    if edt is None or not window_start <= edt < window_end: return False
    inventory.append({'sport':sport,'provider_sport':sk,'league':league,'event_id':str(e.get('id')),
        'home':e.get('home_team'),'away':e.get('away_team'),'commence_time':edt.isoformat(),'source':'PropLine events'})
    return True
football_date_seen={}
fdrows=load_fd()
def extract_event_payloads(obj):
    out=[]
    def walk(x):
        if isinstance(x,dict):
            # Event-like object: has id + teams/time and contains bookmaker/market data.
            if x.get('id') and (x.get('home_team') or x.get('away_team')) and (x.get('bookmakers') or x.get('markets')):
                out.append(x); return
            for v in x.values(): walk(v)
        elif isinstance(x,list):
            for v in x: walk(v)
    walk(obj)
    return out

try:
    sports=get('/sports')
except urllib.error.HTTPError as ex:
    if ex.code != 429: raise
    os.makedirs('scan-output',exist_ok=True)
    report={'date':today,'status':'PROVIDER_RATE_LIMITED','analysis_state':'INCOMPLETE_ANALYSIS',
            'publication_allowed':False,'provider':'PropLine','http_status':429,
            'reason':'Sports catalogue unavailable due to provider rate limit; no analysis was performed',
            'retry_after':ex.headers.get('Retry-After') if ex.headers else None}
    with open('scan-output/provider-status.json','w',encoding='utf-8') as fp:
        json.dump(report,fp,ensure_ascii=False,indent=2)
    print('PROVIDER_RATE_LIMITED: PropLine /sports HTTP 429; no ticket generated. Retry after provider limit resets.')
    raise SystemExit(0)
if not isinstance(sports,list) or not sports:
    raise RuntimeError('PropLine sports catalogue empty or invalid; cannot claim full coverage')
prop_history=load_prop_history(sports)
soccer_sports_seen=0; bulk_events_seen=0; discovered_events_seen=0
for s in sports:
    sk=str(s.get('key','')); title=s.get('title') or sk
    skl=sk.lower(); ttl=str(title).lower()
    isvolley=('volleyball' in skl or 'volleyball' in ttl)
    isfoot=(skl.startswith('soccer_') or 'soccer' in skl or 'soccer' in ttl)
    if not (isfoot or isvolley):continue

    if isfoot:
        soccer_sports_seen+=1
        # IMPORTANT: use PropLine BULK odds for soccer. The per-event /markets
        # discovery path was only yielding one soccer fixture (Aldosivi).
        # PropLine documents bulk /sports/{sport}/odds as returning the full slate.
        wanted=['h2h','totals','team_totals','team_total','team_totals_alternate','alternate_team_totals','total_cards','team_total_cards','team_cards']
        try:
            # Discover the event slate independently from odds. Bulk /odds only
            # contains fixtures for which the requested market keys are currently
            # priced and therefore cannot be used as the fixture calendar.
            try:
                discovered=get(f'/sports/{sk}/events')
                if isinstance(discovered,dict): discovered=discovered.get('events') or discovered.get('data') or []
                if not isinstance(discovered,list): discovered=[]
            except Exception as dex:
                errors.append(f'{sk}:events:{dex}'); discovered=[]
            try:
                bulk=get(f'/sports/{sk}/odds?markets={",".join(wanted)}')
            except Exception as bulk_error:
                errors.append(f'{sk}:bulk_recovered_by_events:{bulk_error}')
                bulk=[]
                if not discovered: errors.append(f'{sk}:UNRECOVERED_COMPETITION_NO_EVENTS')
            priced=extract_event_payloads(bulk)
            if not priced and isinstance(bulk,list): priced=[e for e in bulk if isinstance(e,dict)]
            bulk_events_seen+=len(priced)
            priced_by_id={str(e.get('id')):e for e in priced if isinstance(e,dict) and e.get('id')}
            events=list({str(e.get('id')):e for e in priced+discovered if isinstance(e,dict) and e.get('id')}.values())
            discovered_events_seen+=len(discovered)
            for base_event in events:
                eid=base_event.get('id')
                # Merge discovery metadata with bulk prices when present.
                e={**base_event,**priced_by_id.get(str(eid),{})}
                if not register_fixture(e,'football',title): continue
                if localdt(e.get('commence_time') or e.get('start_time')) <= now: continue
                # If the event exists but is absent from bulk odds, request it
                # directly. This fixes competitions omitted by the bulk market response.
                if not e.get('bookmakers') and eid:
                    try:
                        detail=get(f'/sports/{sk}/events/{eid}/odds?markets={",".join(wanted)}')
                        if isinstance(detail,dict): e={**e,**detail}
                    except Exception as dex:
                        errors.append(f'{sk}:{eid}:odds:{dex}')
                rawtime=e.get('commence_time') or e.get('start_time')
                edt=localdt(rawtime)
                eday=localday(rawtime)
                football_date_seen[eday]=football_date_seen.get(eday,0)+1
                # Exact Brussels calendar day, including tomorrow in preview mode.
                if edt is not None:
                    if not (window_start <= edt < window_end): continue
                elif eday!=today: continue
                eid=e.get('id'); home=e.get('home_team'); away=e.get('away_team')
                rows=pair_devig(summarize(market_rows(e,set(wanted))))
                for r in rows:r['family']=family(r,'football')
                if not rows:continue
                football.append({'sport':sk,'league':title,'event_id':eid,'home':home,'away':away,'available':wanted,'wanted':wanted,'rows':rows})
        except Exception as ex: errors.append(f'{sk}:bulk:{ex}')
        continue

    # Volleyball keeps event-level discovery because set-handicap keys vary by feed.
    try:events=get(f'/sports/{sk}/events')
    except Exception as e:errors.append(f'{sk}:events:{e}');continue
    for e in events:
        if not register_fixture(e,'volleyball',title): continue
        if localdt(e.get('commence_time') or e.get('start_time')) <= now: continue
        eid=e.get('id'); home=e.get('home_team'); away=e.get('away_team')
        try:
            avail=get(f'/sports/{sk}/events/{eid}/markets')
            raw=(avail.get('markets') or avail.get('data') or []) if isinstance(avail,dict) else avail
            keys=[x.get('key') if isinstance(x,dict) else str(x) for x in (raw or [])]; keys=[x for x in keys if x]
            wanted=[k for k in keys if ('spread' in k.lower() or 'handicap' in k.lower())]
            # Never erase a discovered fixture simply because PropLine has no
            # handicap key/price yet. The daily inventory must expose that gap.
            if not wanted:
                errors.append(f'{sk}:{eid}:VOLLEY_HANDICAP_MARKET_MISSING:{home} vs {away}')
                volley.append({'sport':sk,'league':title,'event_id':eid,'home':home,'away':away,'available':keys,'wanted':[],'rows':[],'market_gap':'HANDICAP_NOT_OFFERED'})
                continue
            odds=get(f'/sports/{sk}/events/{eid}/odds?markets={",".join(wanted)}')
            rows=pair_devig(summarize(market_rows(odds,set(wanted))))
            for r in rows:r['family']=family(r,'volleyball')
            if not rows:
                errors.append(f'{sk}:{eid}:VOLLEY_HANDICAP_ODDS_MISSING:{home} vs {away}')
            volley.append({'sport':sk,'league':title,'event_id':eid,'home':home,'away':away,'available':keys,'wanted':wanted,'rows':rows,'market_gap':None if rows else 'HANDICAP_UNPRICED'})
        except Exception as ex:errors.append(f'{sk}:{eid}:{ex}')

# Selection policy is persisted with every scan so downstream model/admin cannot silently revert to first-found-market logic.
policy={
  'football_market_families':['match_goals','team_goals','match_cards','team_cards'],
  'production_fundamentals':{'match_goals_target_line':1.5,'team_goals_target_lines':[0.5,1.5],'cards':'all match/team lines scanned; referee + both team profiles required for BET','volleyball':'all set handicaps scanned; venue/host/set-form required for BET'},
  'volleyball_market_families':['set_handicap'],
  'compare_markets_within_match':True,
  'rule':'Never select a market merely because it was detected first. For every football match compare all available goal O/U (match and both teams) against all available card O/U (match and both teams). Independent A probability must be compared with de-vig PropLine B probability, price and variance. Retain the best risk/value trade-off for that match before global ranking.',
  'required_for_value':['model_probability','market_prob_devig','edge','ev','context_confidence'],
  'cards_require_referee':True,
  'volleyball_requires_venue_host_context':True,
  'missing_independent_A':'NO_BET',
  'daily_top_n':10,
  'top10_rule':'Rank the ten strongest validated values across football and volleyball only after within-match market comparison. Different market families compete directly; do not reserve slots by sport or market.',
  'ticket_rule':'Choose 2 or max 3 strongest genuine values only after Daily Gate passes; combined odds >=2.00 is a target, never a reason to force a leg.',
  'daily_gate':{'min_total_events':10,'min_football_events':5,'alternative_min_full_ab_candidates':4,'min_qualified_candidates':2,'min_edge':0.03,'min_ev':0.03,'min_context_confidence':0.75,'min_leg_odds':None},
  'challenger_gate':{'experimental':True,'min_qualified_candidates':2,'min_edge':0.03,'min_ev':0.03,'min_context_confidence':0.75,'min_leg_odds':None,'rule':'Parallel audit only: never weakens mandatory independent A, context, cards, venue or Lesson Compliance checks; combined odds >=2.00 remains a target, not a requirement.'},
}
# A v1: independent Football-Data model for football goal markets. Cards stay in the mandatory manual-review queue until referee + both-team disciplinary A exists; volleyball stays manual until venue/set-form A exists. Core goal fallbacks (+0.5 team and +1.5 match) must always remain visible and compete with +1.5 team goals.
# Volley A3 : classement Elo sur les sets, calculé sur l'historique officiel LVF (voir scripts/volley_backtest.py :
# bien calibré sur 2 000+ matchs, mais PAS encore comparé aux cotes du marché => jamais « BET » à lui seul).
from volleyball_history import collect_history, team_key as vteam_key
from volley_model import Elo as VolleyElo, markets as volley_markets, find_team as volley_find_team
from volley_sources import collect_extra as collect_volley_extra
try:
    volley_history, volley_sources = collect_history(now)
except Exception as _ex:  # le scan quotidien ne doit jamais tomber à cause de l'historique volley
    volley_history, volley_sources = [], [{'name':'collect_history','status':'UNAVAILABLE','error':str(_ex)[:200]}]
try:
    _extra_events, _extra_sources = collect_volley_extra(now)   # France (LNV) + Pologne
except Exception as _ex:
    _extra_events, _extra_sources = [], [{'name':'volley_extra','status':'UNAVAILABLE','error':str(_ex)[:200]}]
volley_sources = list(volley_sources) + _extra_sources
volley_elos = {}   # un classement par championnat (jamais mélangés)
_vseason = {}
_vevents = [dict(e, league=e.get('competition') or 'LVF') for e in volley_history if e.get('gender') == 'women' and isinstance(e.get('hs'), int) and isinstance(e.get('as'), int)] + _extra_events
for _e in sorted(_vevents, key=lambda e: e['time']):
    _lg = _e['league']; _elo = volley_elos.setdefault(_lg, VolleyElo(k=48, home_advantage=35))
    _s = int(_e['time'][:4]) if int(_e['time'][5:7]) >= 7 else int(_e['time'][:4]) - 1
    if _lg in _vseason and _s != _vseason[_lg]: _elo.new_season()
    _vseason[_lg] = _s
    _elo.update(vteam_key(_e['home']), vteam_key(_e['away']), _e['hs'], _e['as'])
candidates=[]
for sport,items in [('football',football),('volleyball',volley)]:
    for x in items:
        hf=team_form(x['home'],fdrows) if sport=='football' else None
        af=team_form(x['away'],fdrows) if sport=='football' else None
        a_source='A1 Football-Data' if hf and af else None
        if sport=='football' and (not hf or not af):
            ah=a2_team_form(x['home'],prop_history); aa=a2_team_form(x['away'],prop_history)
            if ah and aa: hf,af,a_source=ah,aa,'A2 PropLine completed current-cycle results'
            else:
                eh=api_football_history(x['home']); ea=api_football_history(x['away'])
                if eh and ea: hf,af,a_source=eh,ea,'A2 API-Football recent competitive results'
        # Volleyball A2 uses completed SET scores only. Score endpoint must expose sets won;
        # with fewer than 4 comparable competitive matches, keep mandatory manual review.
        if sport=='volleyball':
            vh=a2_team_form(x['home'],prop_history); va=a2_team_form(x['away'],prop_history)
            if vh and va: hf,af,a_source=vh,va,'A2 PropLine completed set-results'
        if hf:hf['_name']=x['home']
        if af:af['_name']=x['away']
        elo_games=0
        for r in x['rows']:
            if not r.get('family'):continue
            # BetanoSport compatibility: Asian integer/quarter goal and set lines
            # are excluded from all exported candidates and daily rankings.
            # Half-integer thresholds are retained (e.g. 0.5, 1.5, -1.5).
            if r['family'] in ('match_goals','team_goals','match_cards','team_cards','set_handicap'):
                try:
                    ln = float(r.get('line'))
                    if not math.isfinite(ln) or abs(ln * 2 - round(ln * 2)) > 1e-8 or int(round(ln * 2)) % 2 == 0:
                        continue
                except (ValueError, TypeError):
                    continue
            mp=model_goal_probability(r,hf,af) if sport=='football' and r['family'] in ('match_goals','team_goals') else None
            # Conservative volleyball handicap A2: only exact +/-1.5 set line, based on
            # weighted competitive set-win/loss strength. Preseason is not used.
            if sport=='volleyball' and r['family']=='set_handicap' and hf and af and r.get('line') is not None:
                try:
                    ln=float(r['line']); side_team=tkey(r.get('team') or r.get('description'))
                    if abs(abs(ln)-1.5)<1e-9:
                        # logistic strength from recent set differential; shrink heavily toward 50%.
                        hd=hf['gf']-hf['ga']; ad=af['gf']-af['ga']; delta=(hd-ad if side_team==tkey(x['home']) else ad-hd)
                        base=1/(1+math.exp(-0.42*delta)); mp=.5+.65*(base-.5)
                except: pass
            if sport=='volleyball' and r['family']=='set_handicap' and mp is None and r.get('line') is not None:
                try:
                    ln=float(r['line']); hk,ak=vteam_key(x['home']),vteam_key(x['away'])
                    if abs(abs(ln)-1.5)<1e-9:
                        for _lg,_elo in volley_elos.items():
                            h_,a_=volley_find_team(_elo,hk),volley_find_team(_elo,ak)
                            if h_ and a_ and _elo.games[h_]>=5 and _elo.games[a_]>=5:
                                p_home=_elo.predict_set(h_,a_)
                                is_home=tkey(r.get('team') or r.get('description'))==tkey(x['home'])
                                mk=volley_markets(p_home if is_home else 1-p_home)
                                mp=mk['minus_1_5' if ln<0 else 'plus_1_5']; a_source=f'A3 Elo sets ({_lg}, expérimental)'
                                elo_games=min(_elo.games[h_],_elo.games[a_])
                                break
                except Exception: pass
            bp=r.get('market_prob_devig')
            edge=(mp-bp) if mp is not None and bp is not None else None
            ev=(mp*r['ref']-1) if mp is not None and r.get('ref') else None
            n=min(hf['n'],af['n']) if hf and af else 0
            conf=min(1.0,.55+.04*n) if mp is not None else None
            if a_source and a_source.startswith('A2') and conf is not None: conf=min(conf,.82)
            if a_source and a_source.startswith('A3') and mp is not None: conf=min(.8,.55+.01*elo_games)
            if sport=='football' and r['family']=='match_goals' and r.get('line') is not None and float(r['line'])>1.5:
                reason='OUT_OF_SCOPE_GOAL_LINE_GT_1_5'; status='NO_BET_SCOPE'
            elif mp is None:
                reason='CARD_MANUAL_A_REQUIRED' if r['family'] in ('match_cards','team_cards') else ('VENUE_SET_A_REQUIRED' if sport=='volleyball' else 'INDEPENDENT_A_REQUIRED')
                status='MANUAL_REVIEW' if r['family'] in ('match_cards','team_cards') else 'NO_BET_'+reason
            elif bp is None:
                reason='DEVIG_PAIR_REQUIRED'; status='NO_BET_'+reason
            elif a_source and a_source.startswith('A3') and edge>=.025 and ev>=.01:
                # Expérimental : suivi en paper trading (paris fantômes) tant que le modèle n'a pas battu le marché sur 100+ matchs.
                reason='A3_UNVALIDATED_VS_MARKET' if edge<=.12 else 'A3_EDGE_TOO_LARGE_CHECK'; status='WATCH'
            elif edge>=.06 and ev>=.05 and conf>=.75:
                reason='A_B_VALUE'; status='BET'
            elif edge>=.025 and ev>=.01:
                reason='MARGINAL_VALUE'; status='WATCH'
            else:
                reason='EDGE_OR_EV_INSUFFICIENT'; status='NO_BET'
            c={'sport':sport,'league':x['league'],'event_id':x['event_id'],'match':f"{x['home']} - {x['away']}",**r,
               'model_probability':mp,'A_source':a_source,'edge':edge,'ev':ev,'context_confidence':conf,'status':status,'reason':reason}
            candidates.append(c)
# Daily Gate quality is intentionally stricter than the generic BET label.
full_ab=[z for z in candidates if z.get('model_probability') is not None and z.get('market_prob_devig') is not None]
qualified=[z for z in candidates if z.get('model_probability') is not None and z.get('market_prob_devig') is not None
           and (z.get('edge') or -9)>=.03 and (z.get('ev') or -9)>=.03
           and (z.get('context_confidence') or 0)>=.75]
depth_ok=((len(football)+len(volley)>=10 and len(football)>=5) or len(full_ab)>=4)
daily_gate_pass=depth_ok and len(qualified)>=2
daily_gate_reason='PASS' if daily_gate_pass else ('INSUFFICIENT_MARKET_DEPTH' if not depth_ok else 'INSUFFICIENT_QUALIFIED_CANDIDATES')
# Experimental Challenger gate: compare a less restrictive selection threshold in parallel.
# It never overrides missing A/B, context or historical Lesson Compliance checks.
challenger_qualified=[z for z in candidates if z.get('model_probability') is not None and z.get('market_prob_devig') is not None
                      and (z.get('edge') or -9)>=.03 and (z.get('ev') or -9)>=.03
                      and (z.get('context_confidence') or 0)>=.75]
challenger_gate_pass=depth_ok and len(challenger_qualified)>=2
challenger_reason='PASS' if challenger_gate_pass else ('INSUFFICIENT_MARKET_DEPTH' if not depth_ok else 'INSUFFICIENT_QUALIFIED_CANDIDATES')
# One best validated market per match first, then global ranking. This prevents first-found-market anchoring.
eligible=qualified if daily_gate_pass else []
best_by_match={}
for z in eligible:
    score=(z.get('ev') or -9)+(z.get('edge') or -9)*.5
    if z['match'] not in best_by_match or score>best_by_match[z['match']][0]:best_by_match[z['match']]=(score,z)
top10=[v[1] for v in sorted(best_by_match.values(),key=lambda q:q[0],reverse=True)[:10]]
# Deduplicate provider variants before Discord boards.
dedup={}
for z in candidates:
    dk=(z.get('sport'),z.get('event_id'),z.get('family'),tkey(z.get('team') or z.get('description') or ''),str(z.get('side') or '').lower(),z.get('line'))
    old=dedup.get(dk)
    if old is None or (z.get('best') or 0)>(old.get('best') or 0): dedup[dk]=z
candidates=list(dedup.values())

# Dedicated daily boards: never let our core markets disappear inside the global ranking.
def is_over(z): return str(z.get('side','')).lower()=='over'
def line_is(z,n):
    try: return abs(float(z.get('line'))-n)<1e-9
    except: return False
def board_sort(rows):
    # Discovery board: rank ALL detected lines numerically; never API/alphabetical order.
    # Goal markets: A/B value when available, otherwise market consensus B/implied price.
    # This keeps today's markets visible even when independent A coverage is missing.
    def num(v,default=-999.0):
        try: return float(v) if v is not None else default
        except: return default
    scored=[]
    for z in rows:
        a=z.get('model_probability'); b=z.get('market_prob_devig')
        edge=num(z.get('edge')); ev=num(z.get('ev')); bp=num(b)
        try: imp=1.0/float(z.get('ref')) if float(z.get('ref'))>1 else -999.0
        except: imp=-999.0
        if a is not None and b is not None:
            score=(3,edge,ev,bp,imp)
            z['ranking_basis']='A-B'
        elif b is not None:
            score=(2,bp,imp,-999.0,-999.0)
            z['ranking_basis']='B'
        else:
            score=(1,imp,-999.0,-999.0,-999.0)
            z['ranking_basis']='IMPLIED'
        scored.append((score,z))
    scored.sort(key=lambda q:q[0],reverse=True)
    return [z for _,z in scored]
manual_card_review=board_sort([z for z in candidates if z['sport']=='football' and z['family'] in ('match_cards','team_cards')])
goal_fallbacks=board_sort([z for z in candidates if z['sport']=='football' and ((z['family']=='team_goals' and is_over(z) and (line_is(z,0.5) or line_is(z,1.5))) or (z['family']=='match_goals' and is_over(z) and line_is(z,1.5)))])
# FULL COVERAGE: these production boards must exist before the engine may call the day NO BET.
coverage={
  'MATCH_GOALS':any(z['sport']=='football' and z['family']=='match_goals' for z in candidates),
  'TEAM_O0_5':any(z['sport']=='football' and z['family']=='team_goals' and is_over(z) and line_is(z,0.5) for z in candidates),
  'TEAM_O1_5':any(z['sport']=='football' and z['family']=='team_goals' and is_over(z) and line_is(z,1.5) for z in candidates),
  'MATCH_CARDS':any(z['sport']=='football' and z['family']=='match_cards' for z in candidates),
  'TEAM_CARDS':any(z['sport']=='football' and z['family']=='team_cards' for z in candidates),
  'VOLLEY_SET_HANDICAP':(not volley) or any(z['sport']=='volleyball' and z['family']=='set_handicap' for z in candidates)
}
coverage['PROVIDER_COMPETITIONS']=not any('UNRECOVERED_COMPETITION' in str(e) or ':bulk:' in str(e) or ':events:' in str(e) for e in errors)
coverage['PROVIDER_RATE_LIMITS']=not any('HTTP Error 429' in str(e) for e in errors)
coverage_pass=all(coverage.values())
unresolved_manual=any(z.get('status')=='MANUAL_REVIEW' for z in candidates)
analysis_state='FULL_COVERAGE_PASS' if coverage_pass and not unresolved_manual else 'INCOMPLETE_ANALYSIS'
daily_boards={
  # Keep every detected market visible. board_sort ranks genuine A/B rows first;
  # markets without independent A remain visible as WATCH/UNMODELED instead of
  # disappearing or being mistaken for ranked value.
  'match_over_1_5':board_sort([z for z in candidates if z['sport']=='football' and z['family']=='match_goals' and is_over(z) and line_is(z,1.5)]),
  'team_over_0_5':board_sort([z for z in candidates if z['sport']=='football' and z['family']=='team_goals' and is_over(z) and line_is(z,0.5)]),
  'team_over_1_5':board_sort([z for z in candidates if z['sport']=='football' and z['family']=='team_goals' and is_over(z) and line_is(z,1.5)]),
  'cards':board_sort([z for z in candidates if z['sport']=='football' and z['family'] in ('match_cards','team_cards')]),
  'volley_set_handicap':board_sort([z for z in candidates if z['sport']=='volleyball' and z['family']=='set_handicap']),
  'manual_card_review':manual_card_review,
  'goal_fallbacks':goal_fallbacks
}
challenger_gate={'pass':challenger_gate_pass,'reason':challenger_reason,'experimental':True,'qualified_candidates':len(challenger_qualified),'thresholds':{'min_qualified_candidates':2,'min_edge':0.03,'min_ev':0.03,'min_context_confidence':0.75,'min_leg_odds':None}}
daily_gate={'pass':daily_gate_pass,'reason':daily_gate_reason,'total_events':len(football)+len(volley),'football_events':len(football),'volleyball_events':len(volley),'full_ab_candidates':len(full_ab),'qualified_candidates':len(qualified),'thresholds':{'min_total_events':10,'min_football_events':5,'alternative_min_full_ab_candidates':4,'min_qualified_candidates':2,'min_edge':0.03,'min_ev':0.03,'min_context_confidence':0.75,'min_leg_odds':None}}
result={'generated_at':now.isoformat(),'challenger':{'experimental':True,'gate_pass':challenger_gate_pass,'qualified_count':len(challenger_qualified),'thresholds':challenger_gate['thresholds'],'qualified':challenger_qualified[:20]},'date':today,'source':'PropLine','daily_gate':daily_gate,'challenger_gate':challenger_gate,'challenger_qualified':challenger_qualified,'A_source':'A1 Football-Data when covered; A2 PropLine completed current-cycle results for uncovered football; conservative completed set-result A2 for volleyball -1.5 when sample permits','selection_policy':policy,'football':football,'volleyball':volley,'candidates':candidates,'top10':top10,'daily_boards':daily_boards,'full_coverage':{'pass':coverage_pass,'blocks':coverage,'unresolved_manual':unresolved_manual,'analysis_state':analysis_state},'errors':errors,
        'note':'A1 is active for covered football goal markets; A2 current-cycle completed-result modelling is active for uncovered football and conservative volleyball -1.5 when enough competitive set history exists. Every card line is now retained in a mandatory manual-review queue for referee + BOTH team profiles + independent A + de-vig B; it must not be discarded merely because automated A is absent. Team O0.5 and match O1.5 are explicit fallback/core alternatives and must always be compared before NO BET. Volleyball still requires venue/set-form A.'}
from pathlib import Path
reference_path=Path('data/fixture-references') / (today+'.json')
reference=json.loads(reference_path.read_text()) if reference_path.exists() else None
preparation=build_preparation(inventory,football,volley,prop_history+football_data_history(fdrows)+openligadb_history()+volley_history,today,now,errors,reference)
preparation['volleyball_history_sources'] = volley_sources
from referee_appointments import collect_sources, enrich_referees, load_appointments
enrich_referees(preparation, load_appointments(today), collect_sources())
referee_by_event = {str(e['event_id']): e['referee'] for e in preparation['fixtures'] if e['sport'] == 'football'}
for card in manual_card_review:
    card['referee'] = referee_by_event.get(str(card['event_id']), {'status': 'PENDING_OFFICIAL_CONFIRMATION'})
    card['selection_allowed'] = False
    card['cards_gate'] = 'PROFILE_REVIEW_REQUIRED' if card['referee']['status'] == 'CONFIRMED' else 'PENDING_OFFICIAL_CONFIRMATION'
write_preparation(preparation)
result['preparation']=preparation
# Mandatory favourites audit: derive favourites from actual 1X2 prices, not team fame.
# Never exclude an important match just because the independent history is absent.
favourite_watchlist=[]
for _event in football:
    _fav=[]
    for _r in _event.get('rows',[]):
        if str(_r.get('market','')).lower() not in ('h2h','moneyline','match_winner'):
            continue
        _name=str(_r.get('team') or _r.get('description') or _r.get('side') or '')
        if tkey(_name) not in (tkey(_event['home']),tkey(_event['away'])):
            continue
        try: _price=float(_r.get('ref'))
        except (ValueError,TypeError):continue
        if math.isfinite(_price) and _price>1: _fav.append((_price,_name))
    if not _fav:continue
    _price,_name=min(_fav)
    if _price>1.80:continue
    _fx=next((v for v in preparation.get('fixtures',[]) if str(v.get('event_id'))==str(_event['event_id']) and v.get('sport')=='football'),{})
    _options=[]
    for z in candidates:
        if str(z.get('event_id'))!=str(_event['event_id']) or z.get('family') not in ('team_goals','match_goals') or str(z.get('side','')).lower()!='over':continue
        try: _line=float(z.get('line')); _odds=float(z.get('ref'))
        except (TypeError,ValueError):continue
        if not math.isfinite(_line) or not math.isfinite(_odds):continue
        if not ((z['family']=='team_goals' and _line in (0.5,1.5)) or (z['family']=='match_goals' and _line==1.5)):continue
        _options.append({'family':z['family'],'team':z.get('team'),'line':_line,'odds':_odds,'model_probability':z.get('model_probability'),'status':z.get('status')})
    favourite_watchlist.append({'event_id':_event['event_id'],'match':f"{_event['home']} - {_event['away']}",
        'favourite':_name,'win_odds_reference':round(_price,3),
        'history_home':len(_fx.get('last10_home') or []),'history_away':len(_fx.get('last10_away') or []),
        'history_status':'COMPLETE' if len(_fx.get('last10_home') or [])>=10 and len(_fx.get('last10_away') or [])>=10 else 'MISSING_HISTORY_REVIEW_REQUIRED',
        'goal_markets':_options})
favourite_watchlist.sort(key=lambda z:z['win_odds_reference'])
result['favourites_audit']={'rule':'Mandatory review for all 1X2 favourites priced <=1.80; missing history remains visible',
    'favourites_count':len(favourite_watchlist),'missing_history_count':sum(x['history_status']!='COMPLETE' for x in favourite_watchlist),
    'fixtures':favourite_watchlist}
os.makedirs('scan-output',exist_ok=True)
with open('scan-output/favourites-audit.json','w',encoding='utf-8') as _favourites_file:
    json.dump(result['favourites_audit'],_favourites_file,ensure_ascii=False,indent=2)

from simple_combinations import build_combinations, build_daily_shortlist, candidate_validated
shortlist=build_daily_shortlist(candidates,preparation['fixtures'],today)
with open('scan-output/daily-shortlist.json','w',encoding='utf-8') as _shortlist_file:
    json.dump(shortlist,_shortlist_file,ensure_ascii=False,indent=2)
from shadow_picks import build_shadow_payload
with open('scan-output/shadow-picks.json','w',encoding='utf-8') as _shadow_file:
    json.dump(build_shadow_payload(shortlist,candidates,preparation['fixtures'],today),_shadow_file,ensure_ascii=False,indent=2)
combo_board=build_combinations(candidates,preparation['fixtures'],today)
result['daily_combinations']=combo_board
os.makedirs('scan-output',exist_ok=True)
with open('scan-output/daily-combinations.json','w',encoding='utf-8') as _combo_file:
    json.dump(combo_board,_combo_file,ensure_ascii=False,indent=2)

# PRODUCTION POLICY: prefer simple, repeatable scenarios over spectacular EV outliers.
# Price is a sanity gate, not a reason to escalate from team O0.5 to O1.5.
# This is an exploratory ordering; never override independent validation.
def _simple_market_priority(z):
    family=z.get('family')
    side=str(z.get('side') or '').lower()
    try: line=float(z.get('line'))
    except (TypeError,ValueError): line=None
    if family=='team_goals' and side=='over' and line==0.5: return 5
    if family=='match_goals' and side=='over' and line==1.5: return 4
    if family=='team_goals' and side=='over' and line==1.5: return 3
    if family=='set_handicap' and line in (-1.5,1.5,2.5,-2.5): return 2
    if family in ('match_cards','team_cards'): return 1
    return 0

# The historic 'easy markets first' lens is a parallel discovery board, not
# a claim of certainty. Full history, opposition quality and context remain gates.
simple_scenarios=sorted(candidates,key=lambda z:(
    int(z.get('status')=='BET'),
    int(z.get('model_probability') is not None),
    float(z.get('model_probability') or 0),
    _simple_market_priority(z),
    -abs(float(z.get('ref') or 1.0)-1.5)
),reverse=True)
result['simple_scenario_policy']={
    'goal':'highest evidence-backed probability for a simple scenario, then acceptable price',
    'no_forced_odds':True,'no_ev_outlier_hunting':True,
    'status':'DISCOVERY_ONLY_UNTIL_HISTORY_CONTEXT_AUDIT',
    'top_candidates':simple_scenarios[:50]}

# Frozen pre-match audit board. Never infer success from the odds or hindsight.
# A market is rankable only when the independent A/B model and BOTH teams'
# complete ten-match history are present. Otherwise it is discovery-only.
import csv
from pathlib import Path as _AuditPath
_audit_fixtures={str(x.get('event_id')):x for x in preparation.get('fixtures',[])}
_audit_best={}
for _z in candidates:
    _fx=_audit_fixtures.get(str(_z.get('event_id')),{})
    _h=_fx.get('last10_home') or []
    _a=_fx.get('last10_away') or []
    _complete=len(_h)>=10 and len(_a)>=10
    _ab=all(_z.get(k) is not None for k in ('model_probability','market_prob_devig','edge','ev'))
    _confidence=(_z.get('context_confidence') or 0)>=0.75
    _rankable=_complete and _ab and _confidence and _z.get('status')=='BET'
    _price=_z.get('ref')
    _audit={'event_id':_z.get('event_id'),'sport':_z.get('sport'),
        'match':_z.get('match'),'family':_z.get('family'),
        'team':_z.get('team'),'side':_z.get('side'),'line':_z.get('line'),
        'odds_reference':_price,'model_probability':_z.get('model_probability'),
        'market_prob_devig':_z.get('market_prob_devig'),'edge':_z.get('edge'),
        'ev':_z.get('ev'),'last10_home_count':len(_h),'last10_away_count':len(_a),
        'history_complete':_complete,'independent_ab_complete':_ab,
        'rankable':_rankable,'reason':('RANKABLE' if _rankable else
          'INCOMPLETE_10_MATCH_HISTORY' if not _complete else
          'MISSING_INDEPENDENT_A_B' if not _ab else 'NOT_VALIDATED'),
        'result':'PENDING','actual_score':None}
    # Discovery ranking only. Never present as a validated betting shortlist.
    _key=(_z.get('sport'),str(_z.get('event_id')))
    _score=(int(_rankable),int(_ab),int(_complete),
            float(_z.get('ev') or -999),float(_z.get('edge') or -999))
    if _key not in _audit_best or _score>_audit_best[_key][0]:
        _audit_best[_key]=(_score,_audit)
_audit_rows=[v[1] for v in sorted(_audit_best.values(),key=lambda x:x[0],reverse=True)]
for _i,_row in enumerate(_audit_rows,1):
    _row['prematch_rank']=_i
    _row['top5']=_i<=5
_audit_stop=False
try:
    _audit_lessons=json.loads(_AuditPath('data/methodology-lessons.json').read_text())
    _audit_stop=_audit_lessons.get('engine_state',{}).get('publication_status')=='STOP_AUDIT_REQUIRED'
except (OSError,ValueError):
    _audit_stop=True  # fail closed
_audit_summary={'date':today,'generated_at':now.isoformat(),
    'publication_stop':_audit_stop,'ranking_type':'FROZEN_PREMATCH',
    'total_fixtures':len(_audit_rows),
    'rankable_fixtures':sum(bool(x['rankable']) for x in _audit_rows),
    'top5_rankable':sum(bool(x['rankable']) for x in _audit_rows[:5]),
    'top5_vs_all':'PENDING_RESULTS',
    'disclaimer':'Provisional discovery ranking; NOT approved betting recommendations. Do not calculate hit rates before verified outcomes.'}
# A passed numeric Daily Gate does not override the persistent publication STOP.
if _audit_stop:
    daily_gate['pass']=False
    daily_gate['reason']='STOP_AUDIT_REQUIRED'
    challenger_gate['pass']=False
    challenger_gate['reason']='STOP_AUDIT_REQUIRED'
    result['daily_gate']=daily_gate
    result['challenger_gate']=challenger_gate
    result['top10']=[]
    result['publication_status']='STOP_AUDIT_REQUIRED'
    result['publication_allowed']=False
else:
    result['publication_status']='DISCOVERY_ONLY_PENDING_FULL_LESSON_COMPLIANCE'
    result['publication_allowed']=False
result['prematch_audit']={'summary':_audit_summary,'rows':_audit_rows}
os.makedirs('scan-output',exist_ok=True)
with open('scan-output/prematch-ranking-audit.json','w') as _f:
    json.dump(result['prematch_audit'],_f,ensure_ascii=False,indent=2)
if _audit_rows:
    with open('scan-output/prematch-ranking-audit.csv','w',newline='',encoding='utf-8-sig') as _f:
        _w=csv.DictWriter(_f,fieldnames=list(_audit_rows[0]))
        _w.writeheader();_w.writerows(_audit_rows)

os.makedirs('scan-output',exist_ok=True)
with open('scan-output/propline-ab-latest.json','w') as f:json.dump(result,f,ensure_ascii=False,indent=2)
def short(z):
    team=(z.get('team') or z.get('description') or '').strip()
    label=(team+' ' if team else '')+str(z.get('side') or '')+' '+str(z.get('line') if z.get('line') is not None else '')
    ab=(f"A {z['model_probability']:.0%} / B {z['market_prob_devig']:.0%}" if z.get('model_probability') is not None and z.get('market_prob_devig') is not None else (f"B {z['market_prob_devig']:.0%}" if z.get('market_prob_devig') is not None else 'A/B à compléter'))
    rankinfo=(f"Edge {z['edge']:+.1%} / EV {z['ev']:+.1%}" if z.get('ranking_basis')=='A-B' and z.get('edge') is not None else (f"rang B {z['market_prob_devig']:.1%}" if z.get('ranking_basis')=='B' and z.get('market_prob_devig') is not None else f"rang implicite {(1/z['ref']):.1%}"))

    books_label=", ".join(v["name"] for v in z.get("bookmakers",[]))
    reference="moyenne 2 books" if z.get("books")==2 else "1 book disponible"
    return f"• {z['match']} — {label} @ {z.get('ref',0):.2f} ({reference}: {books_label}) — {ab} — {rankinfo} — {z['status']} — exécution Betano par l'utilisateur"
famcounts={}
for z in candidates: famcounts[z.get('family')]=famcounts.get(z.get('family'),0)+1
summary=[f'🔎 **Préparation PropLine — {today} (09h00 Bruxelles)**',f'Football: {len(football)} | Volley: {len(volley)} | Erreurs API: {len(errors)}',f'Sports soccer vus: {soccer_sports_seen} | Evénements découverts: {discovered_events_seen} | Evénements bulk pricés: {bulk_events_seen}',f"Dates football bulk: {dict(sorted(football_date_seen.items(), key=lambda q:str(q[0])))}",f"Familles: match_goals={famcounts.get('match_goals',0)} | team_goals={famcounts.get('team_goals',0)} | match_cards={famcounts.get('match_cards',0)} | team_cards={famcounts.get('team_cards',0)}", 'Discord = découverte complète classée numériquement: A-B si disponible, sinon B, sinon probabilité implicite. Jamais ordre API/alphabetique.']
summary.append(f"FAVORIS 1X2 <=1.80 : {len(favourite_watchlist)} matchs audités / {result['favourites_audit']['missing_history_count']} historiques incomplets (revue obligatoire).")
for _fav in favourite_watchlist[:15]:
    _goals=', '.join(f"{v['family']} {v['team'] or 'match'} O{v['line']} @{v['odds']:.2f}" for v in _fav['goal_markets'] if v.get('odds'))
    summary.append(f"• {_fav['match']} — favori {_fav['favourite']} 1X2 @{_fav['win_odds_reference']:.2f} — {_fav['history_status']} — {_goals or 'marchés de buts absents'}")
summary.append(f"🎯 **SHORTLIST DU JOUR — {shortlist['available']}/6 PICKS SUIVIS** (suivi statistique : ce ne sont pas des paris recommandés)")
for _pick in shortlist['selections']:
    _label=(_pick['team'] or 'Match')+' '+(str(_pick['side'] or '')+' ' if _pick['family']=='set_handicap' else '+')+str(_pick['line']).replace('.',',')
    summary.append(f"• {_pick['match']} — {_label} @{_pick['raw_propline_odds']:.2f} — {_pick['sport']} / {_pick['family']} — historiques {_pick['home_history']}/10 & {_pick['away_history']}/10 — {'✅ validé' if _pick.get('validated') else '⛔ non validé'}")
if shortlist['available']<4:
    summary.append("⚠️ Moins de 4 cotes éligibles disponibles : ne pas compléter artificiellement.")
if combo_board['validated_combinations']:
    summary.append(f"✅ COMBINÉS VALIDÉS 2–3 SÉLECTIONS @2.00–2.60 : {combo_board['validated_combinations']} (chaque jambe : A indépendant + B dévigé + edge/EV + 10 matchs par équipe). Exécution Betano par l'utilisateur.")
    for _combo in combo_board['top_combinations'][:5]:
        _legs=' + '.join(f"{l['match']} {l['team'] or 'match'} O{l['line']} @{l['odds']:.2f}" for l in _combo['legs'])
        summary.append(f"• {_combo['reference_odds']:.2f} [VALIDÉ] {_legs}")
else:
    summary.append("🛑 **NO BET — aucun combiné validé aujourd'hui.** Aucune combinaison « de découverte » n'est proposée : une jambe sans analyse indépendante complète n'entre jamais dans un combiné.")
_dt=combo_board['daily_ticket']
if _dt['tier']=='NO_TICKET':
    summary.append(f"🎯 **TICKET DU JOUR : jour sans** — {_dt['reason']}")
else:
    _c=_dt['combination']
    _tag='✅ VALIDÉ' if _dt['tier']=='VALIDATED' else '⚠️ NON VALIDÉ (meilleure option, mise réduite)'
    _legs=' + '.join(f"{l['match']} {l['team'] or 'match'} O{l['line']} @{l['odds']:.2f} {'✅' if l['validated'] else '⛔'}" for l in _c['legs'])
    summary.append(f"🎯 **TICKET DU JOUR [{_tag}]** @{_c['reference_odds']:.2f} — {_legs} | EV modèle {_c['model_joint_ev_independence_assumption']:+.1%}")
summary.append(f"Inventaire: football={preparation['counts']['football']} | volley={preparation['counts']['volleyball']} | écarts Flashscore={len(preparation['unmatched_reference_fixtures'])}. Rapport complet JSON/Markdown dans les artifacts. Analyse dans le chat; aucun ticket publié.")
summary.append(f"Arbitres: {preparation['referee_counts']['CONFIRMED']} confirmés / {preparation['referee_counts']['PENDING_OFFICIAL_CONFIRMATION']} en attente. Cartons bloqués sans confirmation officielle; sources et snapshots dans les artifacts.")
summary.append(f"Volley: {len(volley_history)} résultats officiels en sets collectés. H2H reconstruits quand les deux équipes sont rapprochées; couverture partielle, fréquences descriptives uniquement.")
summary.append("Référence: maximum 2 bookmakers par marché, priorité Pinnacle / bet365; remplacement stable si absents. B = moyenne dévigée par bookmaker. EV affichée = référence provisoire; PropLine sert de référence de prix; l'utilisateur vérifie seulement la disponibilité au moment de jouer sur Betano.")
summary.append(f"FULL COVERAGE: {'✅ PASS' if analysis_state=='FULL_COVERAGE_PASS' else '⚠️ INCOMPLETE_ANALYSIS'} | {coverage} | manual_pending={unresolved_manual}")
if _audit_stop: summary.append('⚠️ PUBLICATION STOP actif (data/methodology-lessons.json): scan en découverte seulement.')
summary.append(f"Daily Gate STANDARD: {'✅ PASS' if daily_gate_pass else '🛑 NO BET DAY'} | qualifiés={len(qualified)} | A+B complets={len(full_ab)} | raison={daily_gate_reason}")
summary.append(f"Challenger EXPÉRIMENTAL: {'✅ PASS' if challenger_gate_pass else '🛑 FAIL'} | qualifiés={len(challenger_qualified)} | edge>=3pp, EV>=3%, confiance>=75%, aucune cote minimale universelle | audit parallèle uniquement")
labels=[('⭐ +1.5 BUTS ÉQUIPE','team_over_1_5'),('⚽ +0.5 BUT ÉQUIPE — FALLBACK OBLIGATOIRE','team_over_0_5'),('⚽ +1.5 BUTS MATCH — FALLBACK OBLIGATOIRE','match_over_1_5'),('🟨 CARTONS — REVUE MANUELLE OBLIGATOIRE','manual_card_review'),('🏐 HANDICAP SETS VOLLEY','volley_set_handicap')]
_board_fixtures={str(v.get('event_id')):v for v in preparation.get('fixtures',[])}
for title,key in labels:
    summary.append('\n**'+title+'**')
    all_rows=daily_boards[key]
    rows=[z for z in all_rows if candidate_validated(z,_board_fixtures)][:10]
    hidden=len(all_rows)-len([z for z in all_rows if candidate_validated(z,_board_fixtures)])
    summary.extend(short(z) for z in rows)
    if not rows: summary.append('• Aucun candidat validé')
    if hidden: summary.append(f'• {hidden} candidat(s) non validé(s) masqué(s) — détail dans le rapport JSON')
if not daily_gate_pass and analysis_state=='FULL_COVERAGE_PASS':
    summary.append('\n🛑 **NO BET DAY — profondeur/qualité insuffisante. Ne pas forcer un combiné >=2.00.**')
if analysis_state=='INCOMPLETE_ANALYSIS': summary.append('\n⚠️ **INCOMPLETE_ANALYSIS — verdict NO BET interdit tant que les blocs manquants/revues manuelles ne sont pas terminés.**')
summary.append('\n⚠️ CARTONS: ne jamais conclure NO BET à partir de CARD_MANUAL_A_REQUIRED. Chaque ligne cartons doit être revue avec profils cartons des 2 équipes + arbitre + contexte + A indépendant + B dévigé.\n⚽ FALLBACK GOALS: avant NO BET, comparer obligatoirement +0.5 but équipe et +1.5 buts match aux +1.5 buts équipe.\n🏐 Volley: lieu/host + forme sets restent obligatoires avant BET.')
from daily_brief import build_daily_brief, render_daily_brief
_brief=build_daily_brief(candidates,preparation['fixtures'],today)
with open('scan-output/daily-brief.json','w',encoding='utf-8') as _brief_file:
    json.dump(_brief,_brief_file,ensure_ascii=False,indent=2)
from daily_digest import build_digest, render_digest
_digest=build_digest(candidates,preparation['fixtures'],today)
with open('scan-output/daily-digest.json','w',encoding='utf-8') as _digest_file:
    json.dump(_digest,_digest_file,ensure_ascii=False,indent=2)
# Discord = digest court (jambes + solidité + combinés). Le détail complet reste dans les logs et les artifacts.
if os.environ.get('DISCORD_FULL','').lower()=='true':
    post_summary(render_daily_brief(_brief))
    post_summary('\n'.join(summary))
else:
    print(render_daily_brief(_brief)); print('\n'.join(summary))
    post_summary(render_digest(_digest))
