"""Verified best-of-five volleyball results from official public calendars."""
import json
import re
import unicodedata
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlencode, urlparse, parse_qs
from zoneinfo import ZoneInfo

TZ = ZoneInfo('Europe/Brussels')
MONTHS = {'gennaio':1,'febbraio':2,'marzo':3,'aprile':4,'maggio':5,'giugno':6,'luglio':7,'agosto':8,'settembre':9,'ottobre':10,'novembre':11,'dicembre':12}
SOURCES = [
 ('LVF A1', 'https://ww5.legavolleyfemminile.it/MobileCalendario.asp?id=1', 'LVF_A1'),
 ('LVF A2', 'https://ww5.legavolleyfemminile.it/MobileCalendario.asp?id=2', 'LVF_A2'),
]
class CalendarHTML(HTMLParser):
    def __init__(self):
        super().__init__(); self.parts=[]; self.selects={}; self.select=None; self.option=None
    def handle_starttag(self, tag, attrs):
        attrs=dict(attrs)
        if tag in ('tr','br','hr','p','div'): self.parts.append('\n')
        if tag in ('td','th'): self.parts.append('|')
        if tag=='select': self.select=attrs.get('id') or attrs.get('name'); self.selects[self.select]=[]
        if tag=='option': self.option={'value':attrs.get('value'), 'label':'', 'selected':'selected' in attrs}
    def handle_endtag(self, tag):
        if tag in ('tr','p','div'): self.parts.append('\n')
        if tag=='option' and self.option is not None:
            if self.select: self.selects[self.select].append(self.option)
            self.option=None
        if tag=='select': self.select=None
    def handle_data(self, data):
        self.parts.append(data)
        if self.option is not None: self.option['label']+=data

def valid_sets(h, a):
    return isinstance(h,int) and isinstance(a,int) and ((h==3 and 0<=a<=2) or (a==3 and 0<=h<=2))

def parse_lvf(html, url, competition, now):
    parser=CalendarHTML(); parser.feed(html)
    text=''.join(parser.parts).replace('\xa0',' ')
    heading=re.compile(r'Giornata[^\n]*?\b(\d{1,2})\s+('+'|'.join(MONTHS)+r')\s+(\d{4})\s+Ore\s+(\d{1,2}):(\d{2})', re.I)
    headings=list(heading.finditer(text)); results=[]
    for n, h in enumerate(headings):
        date=datetime(int(h[3]),MONTHS[h[2].lower()],int(h[1]),int(h[4]),int(h[5]),tzinfo=TZ)
        block=text[h.end():headings[n+1].start() if n+1<len(headings) else len(text)]
        lines=block.splitlines()
        for i,line in enumerate(lines):
            cells=[re.sub(r'\s+',' ',c).strip() for c in line.split('|')]
            for j,cell in enumerate(cells):
                score=re.fullmatch(r'([0-3])\s*-\s*([0-3])',cell)
                if not score or j==0 or j+1>=len(cells): continue
                home,away=cells[j-1],cells[j+1]
                # Unsponsored official women's names retain explicit gender.
                if home.lower() in ('bergamo','casalmaggiore','perugia','trentino'): home += ' W'
                if away.lower() in ('bergamo','casalmaggiore','perugia','trentino'): away += ' W'
                hs,as_=map(int,score.groups())
                if not home or not away or not valid_sets(hs,as_): continue
                tail=[]
                for later in lines[i+1:]:
                    if re.search(r'\|.*\|',later): break
                    tail.append(later)
                note=' '.join(tail)
                override=re.search(r'(\d{1,2})/(\d{1,2})/(\d{4})\s+alle\s+ore\s+(\d{1,2}):(\d{2})',note,re.I)
                when=date
                if override:
                    when=datetime(int(override[3]),int(override[2]),int(override[1]),int(override[4]),int(override[5]),tzinfo=TZ)
                else:
                    clock=re.search(r'ore\s+(\d{1,2}):(\d{2})',note,re.I)
                    if clock: when=date.replace(hour=int(clock[1]),minute=int(clock[2]))
                if when>=now: continue
                results.append({'sport':'volleyball_official','home':home,'away':away,'hs':hs,'as':as_,
                                'time':when.isoformat(),'score_unit':'sets','score_verified':True,
                                'competition':competition,'source':'Lega Volley Femminile official calendar',
                                'source_url':url,'retrieved_at':now.isoformat(),'gender':'women'})
    return results, parser.selects

def collect_history(now, directory='scan-output/volleyball-history'):
    out=Path(directory);out.mkdir(parents=True,exist_ok=True)
    history=[];sources=[]
    base='https://ww5.legavolleyfemminile.it/MobileCalendario.asp'
    season = now.year if now.month >= 7 else now.year - 1
    def fetch(job):
        name,url,competition=job
        record={'name':name,'url':url,'retrieved_at':now.isoformat()}
        try:
            with urlopen(Request(url,headers={'User-Agent':'MatchLens internal research/1.0'}),timeout=15) as response:
                body=response.read(3_000_001)
                if len(body)>3_000_000: raise ValueError('Calendar exceeds snapshot limit')
                html=body.decode(response.headers.get_content_charset() or 'utf-8',errors='replace')
            filename=re.sub(r'[^a-zA-Z0-9]','_',name)+'.html'
            (out/filename).write_text(html)
            events,selects=parse_lvf(html,url,competition,now)
            requested=parse_qs(urlparse(url).query)
            for parameter,selector in [('Anno','Anno'),('IdCampionato','Campionato'),('IdFase','Fase')]:
                selected=[o['value'] for o in selects.get(selector,[]) if o.get('selected')]
                if parameter in requested and selected != requested[parameter]:
                    raise ValueError('Calendar selector does not match requested '+parameter)
            record.update(status='PARSED' if events else 'NO_VERIFIED_RESULTS',results=len(events),selectors=selects)
            return events,record
        except Exception as error:
            record.update(status='UNAVAILABLE',error=str(error)[:250],results=0)
            return [],record
    seeds=[(f'LVF season {year}',base+'?'+urlencode({'ID':1,'Anno':year}), 'LVF_A1') for year in range(season,season-6,-1)]
    with ThreadPoolExecutor(max_workers=6) as pool:
        seed_results=list(pool.map(fetch,seeds))
    jobs=[]
    for year,(events,record) in zip(range(season,season-6,-1),seed_results):
        # IDs are read from the public season selector, not guessed.
        sources.append(record)
        for competition in record.get('selectors',{}).get('Campionato',[]):
            label=competition['label'].lower()
            if not re.search(r'^(serie|lvf|regular season)\s+a[12]\b',label): continue
            kind='LVF_A1' if re.search(r'\ba1\b',label) else 'LVF_A2'
            for phase in (1,2):
                jobs.append((f"{kind}_{year}_{competition['value']}_{phase}",base+'?'+urlencode({'ID':1,'Anno':year,'IdCampionato':competition['value'],'IdFase':phase}),kind))
    with ThreadPoolExecutor(max_workers=6) as pool:
        fetched=list(pool.map(fetch,jobs[:36]))
    seen=set()
    for events,record in fetched:
        sources.append(record)
        for event in events:
            identity=(event['time'],team_key(event['home']),team_key(event['away']))
            if identity in seen: continue
            seen.add(identity);history.append(event)
    (out/'history.json').write_text(json.dumps(history,ensure_ascii=False,indent=2))
    (out/'sources.json').write_text(json.dumps(sources,ensure_ascii=False,indent=2))
    return history,sources


# Explicit sponsor/provider aliases; never merge men's and women's teams.
ALIASES = {
 'hondacuneograndavolley':'cuneow', 'euroteklaicauyba':'bustoarsiziow',
 'imocovolleyconegliano':'coneglianow', 'proseccodocimococonegliano':'coneglianow',
 'omagmtsangiovanniinmno':'sangiovanniinmarignanow',
 'nuvolialtafrattepadova':'padovaw', 'caldaiemelgarivbccremonese':'vbccremonesew',
 'valsabbinamilleniumbrescia':'bresciaw',
 'savinodelbenescandicci':'scandicciw', 'savinodelbenescandicciw':'scandicciw',
 'realemutuafenerachieri':'chieriw', 'chieriw':'chieriw',
 'numiaverovolleymilano':'milanow', 'verovolleymilanow':'milanow', 'milanow':'milanow',
 'ilbisontefirenze':'firenzew', 'megaboxondsaviovallefoglia':'vallefogliaw',
 'omagconsolinivolley1907':'san giovanni in marignano w',
 'laicacioccolatouyba':'bustoarsiziow', 'uybabustoarsiziow':'bustoarsiziow',
 'igorgorgonzolanovara':'novaraw', 'choruslifevolleybergamo':'bergamow',
 'cbfbalduccihrmacerata':'macerataw',
 'proseccodocacarraroimococonegliano':'coneglianow', 'imococoneglianow':'coneglianow',
 'grandavolleycuneo':'cuneow', 'bancavalsabbinamilleniumbrescia':'bresciaw',
 'cdavolleytalmassonsfvg':'talmassonsw',
}
def team_key(name):
    text=unicodedata.normalize('NFKD',str(name).lower()).encode('ascii','ignore').decode()
    normalized=re.sub(r'[^a-z0-9]','',text)
    return re.sub(r'[^a-z0-9]','',ALIASES.get(normalized,normalized))

def handicap_profile(events, team):
    verified=[e for e in events if e.get('score_unit')=='sets' and e.get('score_verified') is True and valid_sets(e.get('hs'),e.get('as'))]
    samples=[]
    for e in verified:
        if team_key(team) not in (team_key(e['home']),team_key(e['away'])): continue
        own,other=(e['hs'],e['as']) if team_key(team)==team_key(e['home']) else (e['as'],e['hs'])
        samples.append(own-other)
    n=len(samples)
    return {'sample_size':n,'minus_1_5_covers':sum(d>1.5 for d in samples),
            'plus_1_5_covers':sum(d+1.5>0 for d in samples),
            'minus_1_5_frequency':sum(d>1.5 for d in samples)/n if n else None,
            'plus_1_5_frequency':sum(d+1.5>0 for d in samples)/n if n else None,
            'status':'DESCRIPTIVE_ONLY' if n else 'MISSING_VERIFIED_SETS',
            'independent_probability_A':None,
            'note':'Observed frequency is not a calibrated probability. Opponent quality, roster, venue and rest still require review.'}

if __name__=='__main__':
    history,sources=collect_history(datetime.now(TZ))
    print(json.dumps({'results':len(history),'sources':sources},ensure_ascii=False))
