import { createClient } from "@/lib/supabase/server";
import { latestDailyTickets, recentHistoryImport, seedTickets, septemberHistoryImport, type TicketInput } from "@/lib/legacy-tickets";

const legacyTickets = [...seedTickets, ...septemberHistoryImport, ...recentHistoryImport, ...latestDailyTickets];

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

async function identity() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { supabase, user: null, role: null };
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
  return { supabase, user: data.user, role: profile?.role ?? "member" };
}

async function insertTicket(supabase: Awaited<ReturnType<typeof createClient>>, input: TicketInput, userId: string) {
  const total = input.totalOdds ?? Number(input.selections.reduce((value, selection) => value * Number(selection.odds), 1).toFixed(2));
  const { data: ticket, error } = await supabase.from("tickets").upsert({
    external_id: input.externalId ?? null,
    ticket_date: input.ticketDate,
    ticket_time: input.ticketTime ?? null,
    title: input.title,
    sport: input.sport ?? "Multi-sports",
    status: input.status ?? "pending",
    total_odds: total,
    stake: input.stake ?? null,
    source: input.source ?? "admin",
    note: input.note ?? null,
    published: true,
    created_by: userId,
  }, { onConflict: "external_id", ignoreDuplicates: true }).select("id").single();
  if (error) throw error;
  if (!ticket) return null;
  const selections = input.selections.map((selection, index) => ({
    ticket_id: ticket.id,
    sort_order: index,
    sport: selection.sport,
    league: selection.league ?? null,
    event_name: selection.eventName,
    market_type: selection.marketType,
    direction: selection.direction ?? null,
    line: selection.line ?? null,
    selection_label: selection.selectionLabel,
    odds: selection.odds,
    status: selection.status ?? "pending",
    score: selection.score ?? null,
    referee: selection.referee ?? null,
    confidence: selection.confidence ?? null,
    value_score: selection.valueScore ?? null,
    rationale: selection.rationale ?? null,
    builder_components: selection.builderComponents ?? [],
  }));
  const { error: selectionError } = await supabase.from("selections").insert(selections);
  if (selectionError) throw selectionError;
  return ticket.id as number;
}

async function ensureLegacySeed(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, isAdmin: boolean) {
  if (!isAdmin) return;
  const { count } = await supabase.from("tickets").select("id", { count: "exact", head: true });
  if ((count ?? 0) === 0) {
    for (const ticket of legacyTickets) await insertTicket(supabase, ticket, userId);
    return;
  }

  // Keep the external database aligned with the canonical history bundled with
  // the app. This updates imported tickets only; tickets created in the admin
  // interface are never touched.
  for (const input of legacyTickets) {
    if (!input.externalId) continue;
    const total = input.totalOdds ?? Number(input.selections.reduce((value, selection) => value * Number(selection.odds), 1).toFixed(2));
    const { data: ticket } = await supabase.from("tickets").update({
      ticket_date: input.ticketDate,
      ticket_time: input.ticketTime ?? null,
      title: input.title,
      sport: input.sport ?? "Multi-sports",
      status: input.status ?? "pending",
      total_odds: total,
      stake: input.stake ?? null,
      source: input.source ?? "admin",
      note: input.note ?? null,
      published: true,
    }).eq("external_id", input.externalId).select("id").maybeSingle();
    if (!ticket) {
      await insertTicket(supabase, input, userId);
      continue;
    }
    for (const [index, selection] of input.selections.entries()) {
      await supabase.from("selections").update({
        sport: selection.sport,
        league: selection.league ?? null,
        event_name: selection.eventName,
        market_type: selection.marketType,
        direction: selection.direction ?? null,
        line: selection.line ?? null,
        selection_label: selection.selectionLabel,
        odds: selection.odds,
        status: selection.status ?? "pending",
        score: selection.score ?? null,
        referee: selection.referee ?? null,
        confidence: selection.confidence ?? null,
        value_score: selection.valueScore ?? null,
        rationale: selection.rationale ?? null,
        builder_components: selection.builderComponents ?? [],
      }).eq("ticket_id", ticket.id).eq("sort_order", index);
    }
  }
}

export async function GET() {
  const { supabase, user, role } = await identity();
  if (!user) return json({ error: "Authentification requise" }, 401);
  await ensureLegacySeed(supabase, user.id, role === "admin");
  const { data: tickets, error } = await supabase.from("tickets").select("*, selections(*)").order("ticket_date", { ascending: false }).order("id", { ascending: false });
  if (error) return json({ error: error.message }, 500);
  return json((tickets ?? []).map((ticket) => ({ ...ticket, selections: [...(ticket.selections ?? [])].sort((a, b) => a.sort_order - b.sort_order) })));
}

export async function POST(request: Request) {
  const { supabase, user, role } = await identity();
  if (!user) return json({ error: "Authentification requise" }, 401);
  if (role !== "admin") return json({ error: "Accès administrateur requis" }, 403);
  const input = await request.json() as TicketInput;
  if (!input.ticketDate || !input.selections?.length) return json({ error: "Ticket incomplet" }, 400);
  if (input.selections.some((selection) => /carton/i.test(selection.marketType) && (!selection.referee || !/cartons\/match/i.test(selection.referee)))) {
    return json({ error: "Arbitre et moyenne de cartons par match requis pour chaque marché cartons" }, 400);
  }
  try {
    return json({ id: await insertTicket(supabase, input, user.id) }, 201);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Échec de publication" }, 500);
  }
}
