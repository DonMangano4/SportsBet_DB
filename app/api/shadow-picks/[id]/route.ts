import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { adminEmail, isAdminEmail } from "@/lib/admin";
import { SHADOW_STATUSES } from "@/lib/shadow-picks";

async function requireAdmin(): Promise<Response | null> {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  if (!isAdminEmail(user.email)) return Response.json({ error: "Accès administrateur requis" }, { status: 403 });
  return null;
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = Number((await context.params).id);
  if (!Number.isInteger(id)) return Response.json({ error: "Identifiant invalide" }, { status: 400 });
  const body = await request.json().catch(() => null) as { status?: string; closingOdds?: number | null } | null;
  if (!body) return Response.json({ error: "JSON invalide" }, { status: 400 });

  const sets: string[] = []; const values: Array<string | number | null> = [];
  if (body.status !== undefined) {
    if (!(SHADOW_STATUSES as readonly string[]).includes(body.status)) return Response.json({ error: "Statut invalide" }, { status: 400 });
    sets.push("status = ?", "settled_at = ?");
    values.push(body.status, body.status === "pending" ? null : new Date().toISOString());
  }
  if (body.closingOdds !== undefined) {
    if (body.closingOdds !== null && !(typeof body.closingOdds === "number" && Number.isFinite(body.closingOdds) && body.closingOdds > 1)) {
      return Response.json({ error: "closingOdds doit être une cote > 1" }, { status: 400 });
    }
    sets.push("closing_odds = ?"); values.push(body.closingOdds);
  }
  if (!sets.length) return Response.json({ error: "Rien à modifier" }, { status: 400 });
  const result = await env.DB.prepare(`UPDATE shadow_picks SET ${sets.join(", ")} WHERE id = ? AND owner_email = ?`).bind(...values, id, adminEmail()).run();
  if (!result.meta?.changes) return Response.json({ error: "Pick introuvable" }, { status: 404 });
  return Response.json({ ok: true });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = Number((await context.params).id);
  if (!Number.isInteger(id)) return Response.json({ error: "Identifiant invalide" }, { status: 400 });
  await env.DB.prepare("DELETE FROM shadow_picks WHERE id = ? AND owner_email = ?").bind(id, adminEmail()).run();
  return Response.json({ ok: true });
}
