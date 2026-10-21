import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyProfitData, recentSettledTickets } from '../lib/ticket-history.ts';

test('latest results include T3 after U1 despite shuffled input and newer drafts', () => {
  const tickets = [
    { id:112, ticket_date:'2026-10-18', status:'won', total_odds:2.51 },
    { id:115, ticket_date:'2026-10-21', status:'draft', total_odds:2.1 },
    { id:113, ticket_date:'2026-10-19', status:'lost', total_odds:2.22 },
    { id:114, ticket_date:'2026-10-20', status:'won', total_odds:2.08 },
    { id:116, ticket_date:'2026-10-21', status:'pending', total_odds:2.2 },
  ];
  assert.deepEqual(recentSettledTickets(tickets).map(t => t.id), [114,113]);
  assert.equal(tickets[0].id,112);
});

test('monthly profits are net, include empty months and exclude unsettled/void tickets', () => {
  const tickets = [
    {id:1,ticket_date:'2026-08-31',status:'won',total_odds:2.5},
    {id:2,ticket_date:'2026-08-31',status:'lost',total_odds:3},
    {id:3,ticket_date:'2026-09-01',status:'void',total_odds:2},
    {id:4,ticket_date:'2026-10-01',status:'lost',total_odds:3},
    {id:5,ticket_date:'2026-10-20',status:'won',total_odds:2.08},
    {id:6,ticket_date:'2026-11-01',status:'pending',total_odds:2.5},
  ];
  const monthly = monthlyProfitData(tickets);
  assert.deepEqual(monthly.map(m => [m.month,m.profit,m.count]), [['2026-08',25,2],['2026-09',0,0],['2026-10',4,2]]);
});

test('empty history and year boundaries remain valid', () => {
  assert.deepEqual(monthlyProfitData([]),[]);
  const months = monthlyProfitData([{id:1,ticket_date:'2026-12-31',status:'lost',total_odds:2},{id:2,ticket_date:'2027-01-01',status:'won',total_odds:2.21}]);
  assert.deepEqual(months.map(m => [m.month,m.profit]),[['2026-12',-50],['2027-01',60.5]]);
});
