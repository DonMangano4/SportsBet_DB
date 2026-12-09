import { env } from "cloudflare:workers";
import { getUser } from "@/app/auth";
import { adminEmail, isAdminEmail } from "@/lib/admin";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  if (!isAdminEmail(user.email)) return Response.json({ error: "Accès administrateur requis" }, { status: 403 });
  const { id } = await context.params;
  const body = await request.json() as {
    status?: string; method?: string; resetSelections?: boolean; selectionId?: number; selectionStatus?: string;
    analytics?: { modelProbability?: number | null; marketProbability?: number | null; oddsTaken?: number | null; closingOdds?: number | null };
  };
  if (body.method) {
    if (!['validated', 'off_method'].includes(body.method)) return Response.json({ error: 'Méthode invalide' }, { status: 400 });
    await env.DB.prepare('UPDATE tickets SET method = ? WHERE id = ? AND owner_email = ?').bind(body.method, Number(id), adminEmail()).run();
  } else if (body.selectionId && body.analytics) {
    const columns: Array<[keyof NonNullable<typeof body.analytics>, string, "probability" | "odds"]> = [
      ["modelProbability", "model_probability", "probability"], ["marketProbability", "market_probability", "probability"],
      ["oddsTaken", "odds_taken", "odds"], ["closingOdds", "closing_odds", "odds"],
    ];
    const sets: string[] = []; const values: Array<number | null> = [];
    for (const [key, column, kind] of columns) {
      if (!(key in body.analytics)) continue;
      const value = body.analytics[key];
      if (value !== null && value !== undefined) {
        const valid = typeof value === "number" && Number.isFinite(value) && (kind === "probability" ? value > 0 && value < 1 : value > 1);
        if (!valid) return Response.json({ error: `${key} invalide (${kind === "probability" ? "probabilité entre 0 et 1" : "cote > 1"})` }, { status: 400 });
      }
      sets.push(`${column} = ?`); values.push(value ?? null);
    }
    if (!sets.length) return Response.json({ error: "Aucune mesure fournie" }, { status: 400 });
    const result = await env.DB.prepare(
      `UPDATE selections SET ${sets.join(", ")} WHERE id = ? AND ticket_id = ? AND ticket_id IN (SELECT id FROM tickets WHERE owner_email = ?)`
    ).bind(...values, body.selectionId, Number(id), adminEmail()).run();
    if (!result.meta?.changes) return Response.json({ error: "Sélection introuvable" }, { status: 404 });
  } else if (body.selectionId && body.selectionStatus) {
    await env.DB.prepare("UPDATE selections SET status = ? WHERE id = ? AND ticket_id IN (SELECT id FROM tickets WHERE owner_email = ?)").bind(body.selectionStatus, body.selectionId, adminEmail()).run();
    const { results } = await env.DB.prepare("SELECT status FROM selections WHERE ticket_id = ?").bind(Number(id)).all<{ status: string }>();
    const next = results.some((x: { status: string }) => x.status === "lost") ? "lost" : results.some((x: { status: string }) => x.status === "won") && results.every((x: { status: string }) => x.status === "won" || x.status === "void") ? "won" : "pending";
    await env.DB.prepare("UPDATE tickets SET status = ? WHERE id = ? AND owner_email = ?").bind(next, Number(id), adminEmail()).run();
  } else if (body.status) {
    if (!["pending", "won", "lost", "void"].includes(body.status)) return Response.json({ error: "Statut invalide" }, { status: 400 });
    await env.DB.prepare("UPDATE tickets SET status = ? WHERE id = ? AND owner_email = ?").bind(body.status, Number(id), adminEmail()).run();
    // Ticket gagné : toutes les sélections encore en attente sont gagnées (un combiné ne gagne que si tout passe).
    if (body.status === "pending" && body.resetSelections) await env.DB.prepare("UPDATE selections SET status = 'pending' WHERE ticket_id = ? AND ticket_id IN (SELECT id FROM tickets WHERE owner_email = ?)").bind(Number(id), adminEmail()).run();
    if (body.status === "won") await env.DB.prepare("UPDATE selections SET status = 'won' WHERE ticket_id = ? AND status = 'pending' AND ticket_id IN (SELECT id FROM tickets WHERE owner_email = ?)").bind(Number(id), adminEmail()).run();
  }
  return Response.json({ ok: true });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  if (!isAdminEmail(user.email)) return Response.json({ error: "Accès administrateur requis" }, { status: 403 });
  const { id } = await context.params;
  await env.DB.prepare("DELETE FROM tickets WHERE id = ? AND owner_email = ?").bind(Number(id), adminEmail()).run();
  return Response.json({ ok: true });
}
