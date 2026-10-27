import test from 'node:test';
import assert from 'node:assert/strict';
import { ticketPerformance } from '../lib/ticket-performance.ts';

const ticket = (id, status, odds, size, date = '2026-10-26') =>
  ({ id, ticket_date: date, status, total_odds: odds, selections: Array(size).fill({}) });

test('net and ROI use only settled tickets, grouped by actual leg count', () => {
  const input = [ticket(2,'lost',2.58,3), ticket(1,'won',2.48,3), ticket(3,'won',2.19,2), ticket(4,'pending',9,3), ticket(5,'void',9,2), ticket(6,'draft',9,2)];
  const p = ticketPerformance(input);
  assert.equal(p.net,83.5);
  assert.equal(p.stake,150);
  assert.equal(p.roi,83.5/150*100);
  assert.deepEqual(p.bySize.map(g => [g.label,g.count,g.wins,g.net]),[['Doubles',1,1,59.5],['Triples',2,1,24],['4+ sélections',0,0,0]]);
  assert.equal(input[0].id,2);
});

test('streak follows dates and IDs and ignores newer drafts', () => {
  const p = ticketPerformance([ticket(10,'won',2.39,3),ticket(1,'lost',2.58,3,'2026-10-25'),ticket(11,'won',2,2),ticket(12,'pending',2,2)]);
  assert.equal(p.currentStreak,2);
});

test('empty history is finite and money is rounded per ticket', () => {
  const p = ticketPerformance([]);
  assert.equal(p.roi,0); assert.equal(p.net,0); assert.equal(p.currentStreak,0);
  assert.equal(ticketPerformance([ticket(1,'won',2.39,3)]).net,69.5);
});
