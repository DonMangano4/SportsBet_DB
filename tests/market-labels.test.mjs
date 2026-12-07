import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalSport, canonicalMarketType, normaliseLegLabels, normaliseStoredLegLabels } from '../lib/market-labels.ts';
import { marketFamily } from '../lib/leg-stats.ts';

test('sports are merged', () => {
  for (const v of ['Volley', 'Volleyball', 'volley-ball', ' VOLLEYBALL ']) assert.equal(canonicalSport(v), 'Volleyball');
  assert.equal(canonicalSport('Football'), 'Football'); assert.equal(canonicalSport('Tennis'), 'Tennis');
});
test('volleyball market names are merged', () => {
  assert.equal(canonicalMarketType('Volleyball Handicap sets'), 'Handicap sets');
  assert.equal(canonicalMarketType('Handicap sets'), 'Handicap sets');
  assert.equal(canonicalMarketType('Volleyball Vainqueur du match'), 'Vainqueur du match');
  assert.equal(canonicalMarketType('Buts équipe'), 'Buts équipe');          // untouched
  assert.equal(canonicalMarketType('Cartons match'), 'Cartons match');
});
test('legacy handicap direction becomes "Pour" for a negative line only', () => {
  assert.equal(normaliseLegLabels({ sport: 'Volley', marketType: 'Handicap sets', direction: 'Handicap', line: -1.5 }).direction, 'Pour');
  assert.equal(normaliseLegLabels({ sport: 'Volley', marketType: 'Handicap sets', direction: 'Plus de', line: 1.5 }).direction, 'Plus de');
  assert.equal(normaliseLegLabels({ sport: 'Football', marketType: 'Buts équipe', direction: 'Plus de', line: 1.5 }).direction, 'Plus de');
});
test('stored rows keep every other column', () => {
  const row = normaliseStoredLegLabels({ id: 7, sport: 'Volley', market_type: 'Volleyball Handicap sets', direction: 'Handicap', line: -1.5, odds: 1.4 });
  assert.deepEqual(row, { id: 7, sport: 'Volleyball', market_type: 'Handicap sets', direction: 'Pour', line: -1.5, odds: 1.4 });
});
test('every historical volleyball handicap spelling lands in ONE statistics family', () => {
  const fam = [['Handicap sets', 'Pour', -1.5], ['Volleyball Handicap sets', 'Handicap', -1.5], ['Handicap sets', 'Handicap', -1.5]]
    .map(([m, d, l]) => { const n = normaliseLegLabels({ sport: 'Volley', marketType: m, direction: d, line: l }); return marketFamily({ market_type: n.marketType, direction: n.direction, line: n.line }); });
  assert.deepEqual(new Set(fam), new Set(['Handicap sets -1.5']));
});
test('handicap -1.5 and +1.5 are different families', () => {
  assert.notEqual(marketFamily({ market_type: 'Handicap sets', direction: 'Pour', line: -1.5 }), marketFamily({ market_type: 'Handicap sets', direction: 'Plus de', line: 1.5 }));
});
