import { getUser } from "@/app/auth";
import { ensureCrest } from "@/lib/crest-store";

export async function GET(request: Request) {
  if (!await getUser()) return new Response("Authentification requise", { status: 401 });
  const team = new URL(request.url).searchParams.get("team")?.slice(0, 80).trim();
  if (!team) return new Response("Équipe manquante", { status: 400 });
  const crest = await ensureCrest(team).catch(() => null);
  if (!crest) return new Response("Écusson introuvable", { status: 404, headers: { "cache-control": "private, max-age=3600" } });
  return new Response(crest.bytes as unknown as BodyInit, { headers: { "content-type": crest.type, "cache-control": "private, max-age=604800" } });
}
