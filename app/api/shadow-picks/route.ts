import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { adminEmail, isAdminEmail } from "@/lib/admin";
import { parseShadowPayload } from "@/lib/shadow-picks";

async function requireAdmin(): Promise<Response | null> {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  if (!isAdminEmail(user.email)) return Response.json({ error: "Accès administrateur requis" }, { status: 403 });
  return null;
}

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { results } = await env.DB.prepare(
    "SELECT * FROM shadow_picks WHERE owner_email = ? ORDER BY pick_date DESC, id DESC LIMIT 3000"
  ).bind(adminEmail()).all();
  return Response.json(results);
}

// Import idempotent : relancer le scan ou réimporter le même fichier ne crée aucun doublon.
// La première cote vue est conservée ; un pick déjà connu comme « scan » devient « shortlist » si besoin.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const { picks, errors, fatal } = parseShadowPayload(body);
  if (fatal) return Response.json({ error: fatal }, { status: 400 });
  const owner = adminEmail();
  const now = new Date().toISOString();

  const known = new Set<string>();
  for (const date of new Set(picks.map((pick) => pick.pickDate))) {
    const { results } = await env.DB.prepare("SELECT pick_key FROM shadow_picks WHERE owner_email = ? AND pick_date = ?").bind(owner, date).all<{ pick_key: string }>();
    for (const row of results) known.add(row.pick_key);
  }
  const statements = picks.map((p) => env.DB.prepare(
    `INSERT INTO shadow_picks (owner_email, pick_key, pick_date, source, sport, league, event_id, event_name, market_type, direction, line,
       selection_label, odds, status, model_probability, market_probability, kickoff, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)
     ON CONFLICT(owner_email, pick_key) DO UPDATE SET source = CASE WHEN excluded.source = 'shortlist' THEN 'shortlist' ELSE shadow_picks.source END`
  ).bind(owner, p.pickKey, p.pickDate, p.source, p.sport, p.league, p.eventId, p.eventName, p.marketType, p.direction, p.line,
    p.selectionLabel, p.odds, p.modelProbability, p.marketProbability, p.kickoff, now));
  for (let i = 0; i < statements.length; i += 50) await env.DB.batch(statements.slice(i, i + 50));

  const inserted = picks.filter((p) => !known.has(p.pickKey)).length;
  return Response.json({ inserted, alreadyKnown: picks.length - inserted, rejected: errors });
}
