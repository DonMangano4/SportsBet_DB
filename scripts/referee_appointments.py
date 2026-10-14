"""Public source collection; only explicit, recent official checks confirm a referee."""
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen

SOURCES = [
    ('UEFA', 'https://www.uefa.com/uefachampionsleague/', True),
    ('Law 5', 'https://law5-theref.blogspot.com/', False),
    ('Premier League', 'https://www.premierleague.com/en/referees', True),
    ('Ligue 1', 'https://ligue1.com/fr/', True),
    ('AIA', 'https://www.aia-figc.it/designazioni/', True),
    ('RFEF', 'https://rfef.es/es/federacion/arbitros/designaciones', True),
    ('DFB', 'https://www.dfb.de/content/schiedsrichter-ansetzungen', True),
]
OFFICIAL_HOSTS = {urlparse(url).hostname for _, url, official in SOURCES if official}
OFFICIAL_HOSTS.add('www.rbfa.be')

def collect_sources(directory='scan-output/referee-sources'):
    out = Path(directory)
    out.mkdir(parents=True, exist_ok=True)
    def fetch(source):
        name, url, official = source
        record = {'name': name, 'url': url, 'official': official,
                  'checked_at': datetime.now().astimezone().isoformat()}
        try:
            with urlopen(Request(url, headers={'User-Agent': 'MatchLens internal research/1.0'}), timeout=12) as response:
                body = response.read(2_000_001)
                if len(body) > 2_000_000: raise ValueError('Source exceeds snapshot limit')
                filename = name.lower().replace(' ', '-') + '.html'
                (out / filename).write_bytes(body)
                record.update(status='FETCHED', snapshot='referee-sources/' + filename)
        except Exception as error:
            record.update(status='UNAVAILABLE', error=str(error)[:250])
        return record
    with ThreadPoolExecutor(max_workers=7) as pool:
        records = list(pool.map(fetch, SOURCES))
    (out / 'index.json').write_text(json.dumps(records, ensure_ascii=False, indent=2))
    return records

def enrich_referees(report, appointments=None, sources=None):
    # Feed is a documented verification record, never an inferred name from a listing.
    now = datetime.fromisoformat(report['generated_at'])
    appointments = appointments or []
    for event in report['fixtures']:
        applicable = event['sport'] == 'football'
        status = 'PENDING_OFFICIAL_CONFIRMATION' if applicable else 'NOT_APPLICABLE'
        details = {'status': status, 'name': None, 'source_url': None, 'verified_at': None}
        matches = [a for a in appointments if str(a.get('event_id')) == str(event['event_id'])
                   and a.get('date') == report['date'] and a.get('sport') == 'football']
        if applicable and len(matches) == 1:
            a = matches[0]
            try:
                checked = datetime.fromisoformat(a['verified_at'].replace('Z', '+00:00'))
                fresh = checked.tzinfo is not None and 0 <= (now - checked).total_seconds() <= 86400
                official = urlparse(a['source_url']).scheme == 'https' and urlparse(a['source_url']).hostname in OFFICIAL_HOSTS
                if fresh and official and a.get('name', '').strip() and a.get('official_verified') is True:
                    details = {'status': 'CONFIRMED', 'name': a['name'].strip(),
                               'source_url': a['source_url'], 'verified_at': a['verified_at']}
            except (KeyError, ValueError, TypeError):
                pass
        event['referee'] = details
        event['coverage']['referee'] = details['status']
        event['cards_gate'] = {'referee_confirmed': details['status'] == 'CONFIRMED',
                               'status': 'PROFILE_REVIEW_REQUIRED' if details['status'] == 'CONFIRMED' else status,
                               'selection_allowed': False}
    report['referee_sources'] = sources or []
    report['referee_counts'] = {s: sum(e['referee']['status'] == s for e in report['fixtures'])
                                for s in ['CONFIRMED', 'PENDING_OFFICIAL_CONFIRMATION']}
    report['limitations'].append('Source snapshots do not automatically identify or confirm appointments. Missing official checks block card selections; confirmed names still require referee/team profiles, A/B and bookmaker counting rules.')
    return report

def load_appointments(date):
    path = Path('data/referee-appointments') / (date + '.json')
    return json.loads(path.read_text()) if path.exists() else []
