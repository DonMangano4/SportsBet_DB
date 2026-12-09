import { env } from "cloudflare:workers";
import { getUser } from "@/app/auth";
import { adminEmail, isAdminEmail } from "@/lib/admin";

// Sauvegarde complète en JSON (tickets, sélections, picks suivis, jours sans) : téléchargement admin.
export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  if (!isAdminEmail(user.email)) return Response.json({ error: "Accès administrateur requis" }, { status: 403 });
  const owner = adminEmail();
  const all = async (sql: string) => (await env.DB.prepare(sql).bind(owner).all()).results;
  const body = {
    app: "MatchLens", exportedAt: new Date().toISOString(),
    tickets: await all("SELECT * FROM tickets WHERE owner_email = ? ORDER BY ticket_date, id"),
    selections: await all("SELECT s.* FROM selections s JOIN tickets t ON t.id = s.ticket_id WHERE t.owner_email = ? ORDER BY s.ticket_id, s.sort_order"),
    shadow_picks: await all("SELECT * FROM shadow_picks WHERE owner_email = ?"),
    no_bet_days: await all("SELECT day, reason FROM no_bet_days WHERE owner_email = ? ORDER BY day"),
  };
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(body, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="matchlens-sauvegarde-${day}.json"`, "cache-control": "no-store" } });
}
