import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json() as { status?: string; selectionId?: number; selectionStatus?: string };
  if (body.selectionId && body.selectionStatus) {
    await env.DB.prepare("UPDATE selections SET status = ? WHERE id = ? AND ticket_id IN (SELECT id FROM tickets WHERE owner_email = ?)").bind(body.selectionStatus, body.selectionId, user.email).run();
    const { results } = await env.DB.prepare("SELECT status FROM selections WHERE ticket_id = ?").bind(Number(id)).all<{ status: string }>();
    const next = results.some((x) => x.status === "lost") ? "lost" : results.length > 0 && results.every((x) => x.status === "won" || x.status === "void") ? "won" : "pending";
    await env.DB.prepare("UPDATE tickets SET status = ? WHERE id = ? AND owner_email = ?").bind(next, Number(id), user.email).run();
  } else if (body.status) {
    await env.DB.prepare("UPDATE tickets SET status = ? WHERE id = ? AND owner_email = ?").bind(body.status, Number(id), user.email).run();
  }
  return Response.json({ ok: true });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  const { id } = await context.params;
  await env.DB.prepare("DELETE FROM tickets WHERE id = ? AND owner_email = ?").bind(Number(id), user.email).run();
  return Response.json({ ok: true });
}
