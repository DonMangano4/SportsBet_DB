import sys
import unittest
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
sys.path.insert(0,str(Path(__file__).resolve().parent))
from volleyball_history import parse_lvf, valid_sets, handicap_profile, team_key
from daily_preparation import history_for, build_preparation
TZ=ZoneInfo('Europe/Brussels')
class VolleyballTests(unittest.TestCase):
 def test_completed_scores_and_rescheduled_dates(self):
  html='''<div>2ª Giornata Andata - Domenica 11 Ottobre 2026 Ore 17:00</div>
  <table><tr><td>Scandicci W</td><td>3 - 1</td><td>Novara W</td></tr>
  <tr><td>10/10/2026 alle ore 19:30</td></tr>
  <tr><td>Other W</td><td>3 - 3</td><td>Invalid W</td></tr>
  <tr><td>Future W</td><td>3 - 0</td><td>Opp W</td></tr>
  <tr><td>20/10/2026 alle ore 20:00</td></tr></table>'''
  events,_=parse_lvf(html,'https://example.org','LVF',datetime(2026,10,14,tzinfo=TZ))
  self.assertEqual(len(events),1)
  self.assertEqual(events[0]['time'],'2026-10-10T19:30:00+02:00')
  self.assertTrue(events[0]['score_verified'])
 def test_scores_points_and_incomplete_not_sets(self):
  for score in [(75,60),(3,3),(2,1),(0,0)]: self.assertFalse(valid_sets(*score))
 def test_handicap_counts_are_from_selected_team_perspective(self):
  events=[{'home':'A W','away':'B W','hs':3,'as':1,'score_verified':True,'score_unit':'sets'},
          {'home':'B W','away':'A W','hs':3,'as':2,'score_verified':True,'score_unit':'sets'},
          {'home':'A W','away':'B W','hs':0,'as':3,'score_verified':True,'score_unit':'sets'}]
  a=handicap_profile(events,'A W'); b=handicap_profile(events,'B W')
  self.assertEqual((a['minus_1_5_covers'],a['plus_1_5_covers']),(1,2))
  self.assertEqual((b['minus_1_5_covers'],b['plus_1_5_covers']),(1,2))
  self.assertIsNone(a['independent_probability_A'])
 def test_h2h_aliases_venues_dedup_and_ten_limit(self):
  cutoff=datetime(2026,10,14,tzinfo=TZ)
  events=[{'home':'Savino Del Bene Scandicci','away':'Igor Gorgonzola Novara',
           'hs':3,'as':1,'score_verified':True,'score_unit':'sets','sport':'volleyball_official',
           'time':f'2026-09-{day:02d}T18:00:00+02:00'} for day in range(1,13)]
  events.append(events[0])
  selected=history_for(events,'Scandicci W','Novara W','volleyball',cutoff)
  self.assertEqual(len(selected),10)
  self.assertEqual(selected[0]['time'],'2026-09-12T18:00:00+02:00')
  self.assertNotEqual(team_key('Scandicci W'),team_key('Scandicci'))
 def test_selector_ids_do_not_collide(self):
  _,selectors=parse_lvf('<select id="Anno" name="ComboBOX"><option selected value="2026">2026</option></select><select id="Campionato" name="ComboBOX"><option selected value="10">A1</option></select>','x','x',datetime.now(TZ))
  self.assertEqual(selectors['Anno'][0]['value'],'2026')
  self.assertEqual(selectors['Campionato'][0]['value'],'10')
if __name__=='__main__': unittest.main()
