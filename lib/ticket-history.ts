export type HistoryTicket = {
  id: number;
  ticket_date: string;
  status: string;
  total_odds: number;
};

export function recentSettledTickets<T extends HistoryTicket>(tickets: readonly T[], limit = 2): T[] {
  return tickets.filter((ticket) => ticket.status === "won" || ticket.status === "lost")
    .sort((a, b) => b.ticket_date.localeCompare(a.ticket_date) || b.id - a.id)
    .slice(0, limit);
}

export function monthlyProfitData(tickets: readonly HistoryTicket[], fixedStake = 50) {
  const settled = tickets.filter((ticket) => ticket.status === "won" || ticket.status === "lost");
  const buckets = new Map<string, { cents: number; won: number; lost: number }>();
  for (const ticket of settled) {
    const month = ticket.ticket_date.slice(0, 7);
    const bucket = buckets.get(month) ?? { cents: 0, won: 0, lost: 0 };
    bucket.cents += ticket.status === "won"
      ? Math.round((Number(ticket.total_odds) - 1) * fixedStake * 100)
      : -Math.round(fixedStake * 100);
    bucket[ticket.status as "won" | "lost"]++;
    buckets.set(month, bucket);
  }
  const months = [...buckets.keys()].sort();
  if (!months.length) return [];
  const first = months[0].split("-").map(Number);
  const last = months[months.length - 1].split("-").map(Number);
  const data = [];
  for (let index = first[0] * 12 + first[1] - 1; index <= last[0] * 12 + last[1] - 1; index++) {
    const month = `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
    const bucket = buckets.get(month) ?? { cents: 0, won: 0, lost: 0 };
    const date = new Date(`${month}-01T12:00:00Z`);
    data.push({ month,
      label: new Intl.DateTimeFormat("fr-BE", { month: "short", year: "2-digit", timeZone: "UTC" }).format(date),
      fullLabel: new Intl.DateTimeFormat("fr-BE", { month: "long", year: "numeric", timeZone: "UTC" }).format(date),
      profit: bucket.cents / 100, won: bucket.won, lost: bucket.lost, count: bucket.won + bucket.lost });
  }
  return data;
}
