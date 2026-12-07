import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePick, parseShadowPayload, shadowToLeg, MAX_PICKS_PER_REQUEST } from '../lib/shadow-picks.ts';
import { legStats } from '../lib/leg-stats.ts';

const good = (over = {}) => ({ pickKey: '2026-12-03|football|7|team_goals|ajax|over|0.5', pickDate: '2026-12-03', source: 'shortlist', sport: 'football', league: 'Eredivisie', eventId: '7', eventName: 'Ajax - PSV', marketType: 'Buts équipe', direction: 'Plus de', line: 0.5, selectionLabel: 'Ajax — Plus de 0.5 buts', odds: 1.33, modelProbability: 0.8, marketProbability: 0.74, kickoff: '2026-12-03T19:45:00+01:00', ...over });

test('a well-formed pick is accepted and normalised', () => {
  const r = normalizePick(good({ eventName: '  Ajax - PSV  ' }));
  assert.equal(r.ok, true);
  assert.equal(r.value.eventName, 'Ajax - PSV');
  assert.equal(r.value.source, 'shortlist');
  assert.equal(normalizePick(good({ source: 'whatever' })).value.source, 'shortlist');
  assert.equal(normalizePick(good({ source: 'scan' })).value.source, 'scan');
});

test('optional fields may be missing or null', () => {
  const r = normalizePick(good({ league: undefined, eventId: null, kickoff: '', direction: undefined, line: null, modelProbability: undefined, marketProbability: null }));
  assert.equal(r.ok, true);
  assert.deepEqual([r.value.league, r.value.eventId, r.value.kickoff, r.value.direction, r.value.line, r.value.modelProbability, r.value.marketProbability], [null, null, null, null, null, null, null]);
});

test('invalid values are rejected with a reason', () => {
  for (const [over, fragment] of [
    [{ odds: 1 }, 'odds'], [{ odds: '1.5' }, 'odds'], [{ odds: 500 }, 'odds'], [{ modelProbability: 1.2 }, 'modelProbability'],
    [{ marketProbability: 0 }, 'marketProbability'], [{ pickDate: '03/12/2026' }, 'pickDate'], [{ pickKey: '' }, 'pickKey'],
    [{ eventName: 'x'.repeat(201) }, 'eventName'], [{ line: 'abc' }, 'line'], [{ league: 42 }, 'champ texte'],
  ]) {
    const r = normalizePick(good(over));
    assert.equal(r.ok, false, JSON.stringify(over));
    assert.ok(r.error.includes(fragment), `${r.error} should mention ${fragment}`);
  }
  assert.equal(normalizePick(null).ok, false);
  assert.equal(normalizePick('x').ok, false);
});

test('payload accepts {picks} or a bare array, reports bad rows and duplicates, enforces limits', () => {
  const p = parseShadowPayload({ picks: [good(), good({ pickKey: 'b' }), good({ odds: 0.5 }), good()] });
  assert.equal(p.picks.length, 2);
  assert.deepEqual(p.errors.map(e => e.index), [2, 3]);
  assert.equal(parseShadowPayload([good()]).picks.length, 1);
  assert.ok(parseShadowPayload({}).fatal);
  assert.ok(parseShadowPayload({ picks: [] }).fatal);
  assert.ok(parseShadowPayload({ picks: Array.from({ length: MAX_PICKS_PER_REQUEST + 1 }, (_, i) => good({ pickKey: String(i) })) }).fatal);
});

test('exported labels group with played legs in the stats module', () => {
  const rows = [
    { id: 1, pick_date: 'd', source: 'shortlist', sport: 'football', event_name: 'A', market_type: 'Buts équipe', direction: 'Plus de', line: 0.5, selection_label: 'x', odds: 1.3, status: 'won', model_probability: 0.8, market_probability: 0.74, closing_odds: 1.25 },
    { id: 2, pick_date: 'd', source: 'scan', sport: 'football', event_name: 'B', market_type: 'Buts équipe', direction: 'Plus de', line: 0.5, selection_label: 'y', odds: 1.3, status: 'lost' },
    { id: 3, pick_date: 'd', source: 'scan', sport: 'football', event_name: 'C', market_type: 'Buts équipe', direction: 'Plus de', line: 0.5, selection_label: 'z', odds: 1.3, status: 'pending' },
  ];
  const legs = rows.map(shadowToLeg);
  assert.equal(legs[0].odds_taken, 1.3);
  assert.equal(legs[1].model_probability, null);
  const stats = legStats([{ status: 'pending', selections: legs }]);
  assert.equal(stats.overall.legs, 2);
  assert.equal(stats.families.length, 1);
  assert.equal(stats.families[0].family, 'Buts équipe over 0.5');
});
