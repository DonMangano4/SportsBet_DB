import { env } from "cloudflare:workers";
import { getUser } from "@/app/auth";
import { adminEmail, isAdminEmail } from "@/lib/admin";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const validDay = (day: unknown): day is string => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day);

export async function GET() {
  if (!await getUser()) return json({ error: "Authentification requise" }, 401);
  const { results } = await env.DB.prepare("SELECT day AS date, reason FROM no_bet_days WHERE owner_email = ? ORDER BY day").bind(adminEmail()).all();
  return json(results);
}

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return json({ error: "Authentification requise" }, 401);
  if (!isAdminEmail(user.email)) return json({ error: "Accès administrateur requis" }, 403);
  const body = await request.json().catch(() => null) as { date?: string; reason?: string } | null;
  if (!validDay(body?.date)) return json({ error: "Date invalide" }, 400);
  await env.DB.prepare("INSERT INTO no_bet_days (owner_email, day, reason, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(owner_email, day) DO UPDATE SET reason = excluded.reason")
    .bind(adminEmail(), body!.date, (body!.reason ?? "Jour sans : aucun combiné validé.").slice(0, 200), new Date().toISOString()).run();
  return json({ ok: true }, 201);
}

export async function DELETE(request: Request) {
  const user = await getUser();
  if (!user) return json({ error: "Authentification requise" }, 401);
  if (!isAdminEmail(user.email)) return json({ error: "Accès administrateur requis" }, 403);
  const day = new URL(request.url).searchParams.get("date");
  if (!validDay(day)) return json({ error: "Date invalide" }, 400);
  await env.DB.prepare("DELETE FROM no_bet_days WHERE owner_email = ? AND day = ?").bind(adminEmail(), day).run();
  return json({ ok: true });
}
