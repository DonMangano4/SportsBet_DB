import test from 'node:test';
import assert from 'node:assert/strict';
import { wilsonInterval, streakProbability, marketFamily, legStats, brierScores, closingLineValue, MIN_LEGS_FOR_VERDICT } from '../lib/leg-stats.ts';

const leg = (status, odds, extra = {}) => ({ market_type: 'Buts équipe', direction: 'Plus de', line: 1.5, odds, status, ...extra });
const ticket = (...selections) => ({ status: 'won', selections });

test('wilson interval is wide for small samples and contains the observed rate', () => {
  const small = wilsonInterval(15, 28);
  assert.ok(small.low < 0.40 && small.high > 0.68, JSON.stringify(small));
  const big = wilsonInterval(750, 1000);
  assert.ok(big.high - big.low < 0.06);
  assert.deepEqual(wilsonInterval(0, 0), { low: 0, high: 1 });
  assert.ok(wilsonInterval(10, 10).high <= 1 && wilsonInterval(0, 10).low >= 0);
});

test('streak probability matches the 5-in-a-row arithmetic', () => {
  assert.ok(Math.abs(streakProbability(0.536, 5) - 0.0442) < 0.001);
  assert.ok(Math.abs(streakProbability(0.428, 5) - 0.0144) < 0.001);
  assert.equal(streakProbability(1.4, 3), 1);
});

test('market families group French labels and ignore accents/case', () => {
  assert.equal(marketFamily({ market_type: 'Buts équipe', direction: 'Plus de', line: 1.5 }), 'Buts équipe over 1.5');
  assert.equal(marketFamily({ market_type: 'Buts équipe', direction: 'Moins de', line: 3.5 }), 'Buts équipe under 3.5');
  assert.equal(marketFamily({ market_type: 'Cartons match', direction: 'Plus de', line: 3.5 }), 'Cartons match over 3.5');
  assert.equal(marketFamily({ market_type: 'Handicap sets', direction: 'Pour', line: -1.5 }), 'Handicap sets -1.5');
  assert.equal(marketFamily({ market_type: 'Bet Builder' }), 'Bet Builder');
  assert.equal(marketFamily({ market_type: 'Marché inconnu' }), 'Marché inconnu');
});

test('legStats ignores pending/void legs and flags small samples as insufficient', () => {
  const stats = legStats([ticket(leg('won', 1.25), leg('lost', 1.25), leg('pending', 1.25), leg('void', 1.25))]);
  assert.equal(stats.overall.legs, 2);
  assert.equal(stats.overall.wins, 1);
  assert.equal(stats.overall.hitRate, 0.5);
  assert.ok(Math.abs(stats.overall.impliedRate - 0.8) < 1e-9);
  assert.equal(stats.overall.verdict, 'insufficient');
  assert.equal(stats.families.length, 1);
});

test('verdict only claims an edge when the interval clears the implied rate', () => {
  const winners = Array.from({ length: 80 }, () => leg('won', 1.5));
  const strong = legStats([ticket(...winners)]).overall;
  assert.equal(strong.verdict, 'above_market');
  const sample = [...Array(MIN_LEGS_FOR_VERDICT * 2).keys()].map(i => leg(i % 4 === 0 ? 'lost' : 'won', 1.35)); // 75 % vs 74 % implied
  assert.equal(legStats([ticket(...sample)]).overall.verdict, 'no_edge_detected');
  const losers = Array.from({ length: 60 }, (_, i) => leg(i < 10 ? 'won' : 'lost', 1.25));
  assert.equal(legStats([ticket(...losers)]).overall.verdict, 'below_market');
});

test('brier compares model and market on settled legs only', () => {
  const b = brierScores([ticket(
    leg('won', 1.5, { model_probability: 0.9, market_probability: 0.6 }),
    leg('lost', 1.5, { model_probability: 0.9, market_probability: 0.6 }),
    leg('pending', 1.5, { model_probability: 0.9, market_probability: 0.6 }),
    leg('won', 1.5),
  )]);
  assert.equal(b.modelLegs, 2);
  assert.ok(Math.abs(b.model - 0.41) < 1e-9);   // ((0.1)^2 + (0.9)^2)/2
  assert.ok(Math.abs(b.market - 0.26) < 1e-9);  // ((0.4)^2 + (0.6)^2)/2
  assert.equal(brierScores([]).model, null);
});

test('closing line value needs both odds and is positive when beating the close', () => {
  const clv = closingLineValue([ticket(
    leg('won', 1.5, { odds_taken: 1.50, closing_odds: 1.40 }),
    leg('lost', 1.5, { odds_taken: 1.30, closing_odds: 1.40 }),
    leg('won', 1.5, { odds_taken: 1.50 }),
  )]);
  assert.equal(clv.legs, 2);
  assert.ok(Math.abs(clv.average - ((1.5 / 1.4 - 1) + (1.3 / 1.4 - 1)) / 2) < 1e-12);
  assert.equal(clv.positiveShare, 0.5);
  assert.equal(closingLineValue([]).average, null);
});

test("tranches de cote et paliers de solidité", async () => {
  const { oddsBandStats, solidityTierStats } = await import("../lib/leg-stats.ts");
  const legs = [
    { market_type: "Buts équipe", odds: 1.35, status: "won", solidity: 80, model_probability: 0.8 },
    { market_type: "Buts équipe", odds: 1.38, status: "lost", solidity: 75, model_probability: 0.78 },
    { market_type: "Buts équipe", odds: 1.2, status: "won", solidity: 55 },
    { market_type: "Buts équipe", odds: 1.45, status: "lost", solidity: 30 },
    { market_type: "Buts équipe", odds: 1.45, status: "pending", solidity: 90 },
  ];
  const bands = oddsBandStats([{ status: "pending", selections: legs }]);
  assert.deepEqual(bands.map((b) => [b.family, b.legs, b.wins]), [["moins de 1,30", 1, 1], ["1,30 – 1,40", 2, 1], ["1,40 – 1,50", 1, 0]]);
  const tiers = solidityTierStats(legs);
  assert.deepEqual(tiers.map((t) => [t.legs, t.wins]), [[2, 1], [1, 1], [1, 0]]);
  assert.ok(Math.abs(tiers[0].modelAverage - 0.79) < 1e-9);
});
