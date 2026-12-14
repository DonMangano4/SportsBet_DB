import { getUser } from "@/app/auth";
import { ensureCrest } from "@/lib/crest-store";

export async function GET(request: Request) {
  if (!await getUser()) return new Response("Authentification requise", { status: 401 });
  const team = new URL(request.url).searchParams.get("team")?.slice(0, 80).trim();
  if (!team) return new Response("Équipe manquante", { status: 400 });
  const country = new URL(request.url).searchParams.get("country")?.slice(0, 8) || undefined;
  const crest = await ensureCrest(team, country).catch(() => null);
  if (!crest) return new Response("Écusson introuvable", { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(crest.bytes as unknown as BodyInit, { headers: { "content-type": crest.type, "cache-control": "private, max-age=604800" } });
}
