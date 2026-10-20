import sys
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
try:
    from daily_preparation import day_window, history_for, build_preparation, markdown, football_data_history, openligadb_history, key
except ImportError:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from daily_preparation import day_window, history_for, build_preparation, markdown, football_data_history, key

TZ = ZoneInfo('Europe/Brussels')

class PreparationTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 10, 14, 17, tzinfo=TZ)

    def test_football_data_short_year_and_openligadb(self):
        from tempfile import TemporaryDirectory
        import json
        rows=[{'Date':'19/10/26','HomeTeam':'Wolves','AwayTeam':'Portsmouth',
               'FTHG':'2','FTAG':'1'}]
        self.assertEqual(len(football_data_history(rows)),1)
        with TemporaryDirectory() as d:
            path=Path(d)/'matches.json'
            path.write_text(json.dumps([
                {'finished':True,'home':'Wolves','away':'Portsmouth',
                 'home_goals':2,'away_goals':1,'date':'2026-10-19T18:00:00Z'},
                {'finished':False,'home':'A','away':'B',
                 'home_goals':1,'away_goals':0,'date':'2026-10-20T18:00:00Z'}]))
            history=openligadb_history(path)
            self.assertEqual(len(history),1)
            self.assertEqual(history[0]['score_unit'],'goals')

    def test_leipzig_provider_aliases(self):
        self.assertEqual(key('RasenBallsport Leipzig'), key('RB Leipzig'))
        self.assertEqual(key('RB Leipzig'), key('Leipzig'))

    def test_manual_date_formats_match_iso(self):
        iso = day_window('2026-10-17', self.now)
        self.assertEqual(day_window('17-10-2026', self.now), iso)
        self.assertEqual(day_window('17/10/2026', self.now), iso)
        with self.assertRaises(ValueError):
            day_window('2026/17/10', self.now)

    def fixture(self, hour, event='1', sport='football'):
        return {'sport': sport, 'event_id': event, 'home': 'Roma', 'away': 'Real Madrid',
                'league': 'Test', 'commence_time': hour}

    def test_exact_local_day_excludes_adjacent_midnights(self):
        inventory = [self.fixture('2026-10-14T21:59:00Z', 'before'),
                     self.fixture('2026-10-14T22:00:00Z', 'start'),
                     self.fixture('2026-10-15T21:59:00Z', 'end'),
                     self.fixture('2026-10-15T22:00:00Z', 'after')]
        report = build_preparation(inventory, [], [], [], '2026-10-15', self.now, [])
        self.assertEqual([e['event_id'] for e in report['fixtures']], ['start', 'end'])

    def test_inventory_keeps_unpriced_events_and_sport_identity(self):
        inventory = [self.fixture('2026-10-15T18:00:00+02:00'), self.fixture('2026-10-15T18:00:00+02:00'),
                     self.fixture('2026-10-15T18:00:00+02:00', sport='volleyball')]
        report = build_preparation(inventory, [], [], [], '2026-10-15', self.now, [])
        self.assertEqual(report['counts'], {'football': 1, 'volleyball': 1})
        self.assertTrue(all(e['coverage']['odds'] == 'MISSING' for e in report['fixtures']))
        self.assertIsNone(report['ticket'])
        self.assertFalse(report['worldwide_coverage_verified'])

    def test_last_ten_deduplicates_and_excludes_future_or_unknown_scores(self):
        history = [{'sport': 'soccer_test', 'home': 'Roma', 'away': 'Opponent', 'hs': 2, 'as': 1,
                    'time': (self.now - timedelta(days=i)).isoformat()} for i in range(1, 13)]
        history += [history[0], {'sport': 'soccer_test', 'home': 'Roma', 'away': 'Opponent', 'hs': None, 'as': 1, 'time': self.now.isoformat()},
                    {'sport': 'soccer_test', 'home': 'Roma', 'away': 'Opponent', 'hs': 2, 'as': 1, 'time': (self.now + timedelta(days=1)).isoformat()}]
        result = history_for(history, 'Roma', None, 'football', self.now)
        self.assertEqual(len(result), 10)
        self.assertEqual(result[0]['time'], history[0]['time'])

    def test_h2h_includes_both_venues_and_rejects_other_opponents(self):
        history = [{'sport': 'soccer_test', 'home': h, 'away': a, 'hs': 2, 'as': 1,
                    'time': (self.now - timedelta(days=i+1)).isoformat()}
                   for i, (h, a) in enumerate([('Roma', 'Real Madrid'), ('Real Madrid', 'Roma'), ('Roma', 'Other')])]
        self.assertEqual(len(history_for(history, 'Roma', 'Real Madrid', 'football', self.now)), 2)

    def test_volley_scores_never_assumed_to_be_sets(self):
        history = [{'sport': 'volleyball_test', 'home': 'Roma', 'away': 'Real Madrid', 'hs': 75, 'as': 65,
                    'time': (self.now - timedelta(days=1)).isoformat()}]
        result = history_for(history, 'Roma', None, 'volleyball', self.now)
        self.assertEqual(result, [])

    def test_reference_gap_and_markdown_are_explicit(self):
        reference = {'date': '2026-10-15', 'fixtures': [{'sport': 'football', 'home': 'Missing', 'away': 'Other'}]}
        report = build_preparation([], [], [], [], '2026-10-15', self.now, [], reference)
        self.assertEqual(len(report['unmatched_reference_fixtures']), 1)
        self.assertIn('Missing', markdown(report))
        self.assertEqual(report['status'], 'INCOMPLETE_ANALYSIS')

    def test_domestic_history_preserves_card_counts_and_source(self):
        rows = [{'Date': '11/10/2026', 'HomeTeam': 'Como', 'AwayTeam': 'Roma', 'FTHG': '0', 'FTAG': '0',
                 'HY': '2', 'AY': '3', 'HR': '0', 'AR': '1', '_competition': 'I1'},
                {'Date': 'invalid', 'HomeTeam': 'Bad', 'AwayTeam': 'Roma', 'FTHG': '1', 'FTAG': '1'}]
        history = football_data_history(rows)
        self.assertEqual(len(history), 1)
        self.assertEqual(history[0]['away_yellow'], 3)
        self.assertEqual(history[0]['away_red'], 1)
        self.assertEqual(history[0]['source'], 'Football-Data.co.uk CSV')

    def test_aliases_reconcile_providers_without_merging_men_and_women(self):
        self.assertEqual(key('AC Milan'), key('Milan'))
        self.assertEqual(key('FC Nordsjælland'), key('Nordsjaelland'))
        self.assertEqual(key('Oudegem W'), key('Oudegem W'))
        self.assertEqual(key('VDK Gent W'), key('Gent W'))
        self.assertNotEqual(key('Gent W'), key('Gent'))

class RefereeTests(PreparationTests):
    def test_referee_requires_exact_match_recent_official_evidence(self):
        from referee_appointments import enrich_referees
        fixture = self.fixture('2026-10-15T18:00:00+02:00')
        def report(): return build_preparation([fixture], [], [], [], '2026-10-15', self.now, [])
        appointment = {'event_id': '1', 'date': '2026-10-15', 'sport': 'football', 'name': 'Test referee',
                       'source_url': 'https://www.uefa.com/example', 'verified_at': self.now.isoformat(), 'official_verified': True}
        confirmed = enrich_referees(report(), [appointment])['fixtures'][0]
        self.assertEqual(confirmed['referee']['status'], 'CONFIRMED')
        self.assertFalse(confirmed['cards_gate']['selection_allowed'])
        for patch in [{'source_url': 'https://law5-theref.blogspot.com/'}, {'date': '2026-10-14'},
                      {'event_id': '2'}, {'verified_at': (self.now - timedelta(days=2)).isoformat()},
                      {'verified_at': (self.now + timedelta(hours=1)).isoformat()}, {'official_verified': False}]:
            pending = enrich_referees(report(), [{**appointment, **patch}])['fixtures'][0]
            self.assertEqual(pending['referee']['status'], 'PENDING_OFFICIAL_CONFIRMATION')
        self.assertEqual(enrich_referees(report(), [appointment, appointment])['referee_counts']['CONFIRMED'], 0)

if __name__ == '__main__':
    unittest.main()
