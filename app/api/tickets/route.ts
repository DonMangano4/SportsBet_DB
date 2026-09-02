import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";

type SelectionInput = {
  sport: string; eventName: string; marketType: string; direction?: string; line?: number | null;
  selectionLabel: string; odds: number; status?: string; score?: string; confidence?: number | null;
  valueScore?: number | null; rationale?: string;
  builderComponents?: Array<{ marketType: string; selectionLabel: string; direction?: string; line?: number | null }>;
};
type TicketInput = {
  externalId?: string; ticketDate: string; ticketTime?: string; title: string; sport?: string;
  status?: string; totalOdds?: number; stake?: number | null; source?: string; note?: string;
  selections: SelectionInput[];
};

const seedTickets: TicketInput[] = [
  { externalId: "capture-2026-08-28", ticketDate: "2026-08-28", title: "Combiné du 28/08", status: "won", totalOdds: 2.55, source: "capture", selections: [
    { sport: "Football", eventName: "Crystal Palace FC – Manchester City", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but", odds: 1.23, status: "won", score: "1-4" },
    { sport: "Football", eventName: "AC Milan – Venezia FC", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "AC Milan +1,5 but", odds: 1.57, status: "won", score: "2-0" },
    { sport: "Football", eventName: "FC Bayern München – VfB Stuttgart", marketType: "Bet Builder", selectionLabel: "Bayern gagne + moins de 6,5 buts", odds: 1.32, status: "won", score: "5-1", builderComponents: [
      { marketType: "Résultat du match", selectionLabel: "FC Bayern München gagne" },
      { marketType: "Buts match", selectionLabel: "Moins de 6,5 buts", direction: "Moins de", line: 6.5 },
    ] },
  ] },
  { externalId: "capture-2026-08-29", ticketDate: "2026-08-29", title: "Combiné du 29/08", status: "lost", totalOdds: 3.09, source: "capture", selections: [
    { sport: "Football", eventName: "AC Fiorentina – Frosinone", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but", odds: 1.25, status: "won", score: "0-3" },
    { sport: "Football", eventName: "Borussia Dortmund – Hamburger SV", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Borussia Dortmund +1,5 but", odds: 1.40, status: "won", score: "2-0" },
    { sport: "Football", eventName: "Liverpool FC – Nottingham Forest", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Liverpool FC +1,5 but", odds: 1.47, status: "won", score: "2-2" },
    { sport: "Football", eventName: "1. FC Köln – TSG 1899 Hoffenheim", marketType: "Cartons équipe", direction: "Plus de", line: 0.5, selectionLabel: "1. FC Köln +0,5 point de carte", odds: 1.20, status: "lost", score: "3-2", rationale: "Arbitre non analysé" },
  ] },
  { externalId: "capture-2026-08-30-a", ticketDate: "2026-08-30", title: "Combiné offensif du 30/08", status: "won", totalOdds: 2.42, source: "capture", selections: [
    { sport: "Football", eventName: "FC Utrecht – PSV Eindhoven", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "PSV Eindhoven +1,5 but", odds: 1.30, status: "won", score: "1-6" },
    { sport: "Football", eventName: "SC Telstar – AFC Ajax", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "AFC Ajax +1,5 but", odds: 1.33, status: "won", score: "0-4" },
    { sport: "Football", eventName: "Manchester United – Ipswich Town", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Manchester United +1,5 but", odds: 1.40, status: "won", score: "5-2" },
  ] },
  { externalId: "capture-2026-08-30-b", ticketDate: "2026-08-30", title: "Combiné mixte du 30/08", status: "lost", totalOdds: 2.63, source: "capture", selections: [
    { sport: "Football", eventName: "AS Monaco – Olympique Marseille", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but", odds: 1.21, status: "won", score: "2-0" },
    { sport: "Football", eventName: "FC Famalicão – Gil Vicente FC", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but", odds: 1.44, status: "lost", score: "0-0", rationale: "Match fermé · scénario offensif non confirmé" },
    { sport: "Football", eventName: "SS Lazio – Genoa CFC", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "SS Lazio +0,5 but", odds: 1.36, status: "won", score: "1-0" },
    { sport: "Football", eventName: "Cagliari Calcio – Inter Milan", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "Inter Milan +0,5 but", odds: 1.11, status: "won", score: "0-1" },
  ] },
  { externalId: "200014020893", ticketDate: "2026-08-31", ticketTime: "13:07", title: "Combiné du 31/08", status: "won", totalOdds: 2.11, source: "capture", selections: [
    { sport: "Football", eventName: "Atalanta – Bologna FC", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "Atalanta +0,5 but", odds: 1.21, status: "won", score: "1-0", confidence: 8, valueScore: 6 },
    { sport: "Football", eventName: "SL Benfica – GD Estoril Praia", marketType: "Bet Builder", selectionLabel: "Benfica +1,5 but & match -6,5 buts", odds: 1.29, status: "won", score: "2-1", confidence: 9, valueScore: 5, builderComponents: [
      { marketType: "Buts équipe", selectionLabel: "SL Benfica +1,5 but", direction: "Plus de", line: 1.5 },
      { marketType: "Buts match", selectionLabel: "Moins de 6,5 buts", direction: "Moins de", line: 6.5 },
    ] },
    { sport: "Football", eventName: "FC Copenhagen – Sonderjyske", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "FC Copenhagen +1,5 but", odds: 1.35, status: "won", score: "3-1", confidence: 8, valueScore: 7 },
  ] },
  { externalId: "20001414051", ticketDate: "2026-09-01", ticketTime: "11:50", title: "Combiné football & volley du 01/09", status: "won", totalOdds: 2.63, source: "capture", sport: "Multi-sports", selections: [
    { sport: "Football", eventName: "Al-Hilal SFC – Al-Ahli SFC", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Al-Hilal SFC +1,5 but", odds: 1.47, status: "won", score: "3-0" },
    { sport: "Football", eventName: "FC Zurich – BSC Young Boys", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "BSC Young Boys +1,5 but", odds: 1.40, status: "won", score: "2-4" },
    { sport: "Volley", eventName: "Belgique (F) – Allemagne (F)", marketType: "Handicap sets", direction: "Plus de", line: 1.5, selectionLabel: "Allemagne (F) +1,5 set", odds: 1.28, status: "won", score: "2-3" },
  ] },
  { externalId: "current-2026-09-02", ticketDate: "2026-09-02", title: "Combiné en cours", status: "pending", totalOdds: 3.05, source: "capture", selections: [
    { sport: "Football", eventName: "US Sassuolo Calcio – Frosinone", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "US Sassuolo Calcio +1,5 but", odds: 1.78, status: "pending" },
    { sport: "Football", eventName: "Grasshoppers – FC St. Gallen", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "FC St. Gallen +1,5 but", odds: 1.53, status: "pending" },
    { sport: "Football", eventName: "Falkirk – Rangers FC", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "Rangers FC +0,5 but", odds: 1.12, status: "pending" },
  ] },
];

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}
async function ownerEmail() {
  return (await getChatGPTUser())?.email ?? null;
}
async function insertTicket(owner: string, input: TicketInput) {
  const total = input.totalOdds ?? Number(input.selections.reduce((a, s) => a * Number(s.odds), 1).toFixed(2));
  const row = await env.DB.prepare(
    `INSERT INTO tickets (owner_email, external_id, ticket_date, ticket_time, title, sport, status, total_odds, stake, source, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(owner_email, external_id) DO NOTHING RETURNING id`
  ).bind(owner, input.externalId ?? null, input.ticketDate, input.ticketTime ?? null, input.title, input.sport ?? "Football", input.status ?? "pending", total, input.stake ?? null, input.source ?? "manual", input.note ?? null, new Date().toISOString()).first<{ id: number }>();
  if (!row?.id) return null;
  const statements = input.selections.map((s, index) => env.DB.prepare(
    `INSERT INTO selections (ticket_id, sort_order, sport, event_name, market_type, direction, line, selection_label, odds, status, score, confidence, value_score, rationale, builder_components)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(row.id, index, s.sport, s.eventName, s.marketType, s.direction ?? null, s.line ?? null, s.selectionLabel, s.odds, s.status ?? "pending", s.score ?? null, s.confidence ?? null, s.valueScore ?? null, s.rationale ?? null, s.builderComponents ? JSON.stringify(s.builderComponents) : null));
  if (statements.length) await env.DB.batch(statements);
  return row.id;
}
async function seed(owner: string) {
  const existing = await env.DB.prepare("SELECT COUNT(*) AS count FROM tickets WHERE owner_email = ?").bind(owner).first<{ count: number }>();
  if (Number(existing?.count ?? 0) > 0) return;
  for (const ticket of seedTickets) await insertTicket(owner, ticket);
}

export async function GET() {
  const owner = await ownerEmail();
  if (!owner) return json({ error: "Authentification requise" }, 401);
  await seed(owner);
  const { results: ticketRows } = await env.DB.prepare("SELECT * FROM tickets WHERE owner_email = ? ORDER BY ticket_date DESC, id DESC").bind(owner).all();
  const { results: selectionRows } = await env.DB.prepare("SELECT s.* FROM selections s JOIN tickets t ON t.id = s.ticket_id WHERE t.owner_email = ? ORDER BY s.ticket_id DESC, s.sort_order ASC").bind(owner).all();
  return json(ticketRows.map((ticket: any) => ({ ...ticket, selections: selectionRows.filter((s: any) => s.ticket_id === ticket.id).map((s: any) => ({ ...s, builder_components: s.builder_components ? JSON.parse(s.builder_components) : [] })) })));
}

export async function POST(request: Request) {
  const owner = await ownerEmail();
  if (!owner) return json({ error: "Authentification requise" }, 401);
  const input = await request.json() as TicketInput;
  if (!input.ticketDate || !input.title || !input.selections?.length) return json({ error: "Ticket incomplet" }, 400);
  return json({ id: await insertTicket(owner, input) }, 201);
}
