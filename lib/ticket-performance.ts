import type { HistoryTicket } from "./ticket-history";

type PerformanceTicket = HistoryTicket & { selections: readonly unknown[] };

export function ticketPerformance(tickets: readonly PerformanceTicket[], fixedStake = 50) {
  const settled = tickets.filter(ticket => ticket.status === "won" || ticket.status === "lost")
    .sort((a, b) => b.ticket_date.localeCompare(a.ticket_date) || b.id - a.id);
  const profitCents = (ticket: PerformanceTicket) => ticket.status === "won"
    ? Math.round((Number(ticket.total_odds) - 1) * fixedStake * 100)
    : -Math.round(fixedStake * 100);
  const net = settled.reduce((sum, ticket) => sum + profitCents(ticket), 0) / 100;
  const stake = settled.length * fixedStake;
  let currentStreak = 0;
  for (const ticket of settled) {
    if (ticket.status !== "won") break;
    currentStreak++;
  }
  const bySize = [2, 3, 4].map(size => {
    const group = settled.filter(ticket => size === 4 ? ticket.selections.length >= 4 : ticket.selections.length === size);
    return {
      label: size === 4 ? "4+ sélections" : size === 2 ? "Doubles" : "Triples",
      count: group.length,
      wins: group.filter(ticket => ticket.status === "won").length,
      net: group.reduce((sum, ticket) => sum + profitCents(ticket), 0) / 100,
    };
  });
  return { net, stake, roi: stake ? net / stake * 100 : 0, count: settled.length, currentStreak, bySize };
}
