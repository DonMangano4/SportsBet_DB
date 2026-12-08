// Sert les écussons depuis ton propre site (même origine) : plus de blocage par VPN, bloqueur de pub ou hébergeur tiers.
// Seuls les hébergeurs d'images listés sont autorisés (pas de relais ouvert).
const ALLOWED_HOSTS = new Set([
  "assets.football-logos.cc", "resources.premierleague.com", "upload.wikimedia.org", "commons.wikimedia.org",
  "toppng.com", "w7.pngwing.com", "www.vhv.rs", "www.futbox.com", "cdn.prod.website-files.com",
]);
const MAX_BYTES = 1_500_000;

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("u");
  let target: URL;
  try { target = new URL(raw ?? ""); } catch { return new Response("URL invalide", { status: 400 }); }
  if (target.protocol !== "https:" || !ALLOWED_HOSTS.has(target.hostname)) return new Response("Hébergeur non autorisé", { status: 403 });

  const get = (url: string) => fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; MatchLens/1.0)", accept: "image/*" },
    cf: { cacheTtl: 2_592_000, cacheEverything: true },
  } as RequestInit);
  let upstream = await get(target.toString());
  // Les nouveaux écussons n'existent qu'en 512×512 : repli automatique si la taille 700×700 est introuvable.
  if (!upstream.ok && target.pathname.includes("/700x700/")) upstream = await get(target.toString().replace("/700x700/", "/512x512/"));
  const type = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !type.startsWith("image/")) return new Response("Image introuvable", { status: 404 });
  const body = await upstream.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return new Response("Image trop lourde", { status: 413 });
  return new Response(body, { headers: { "content-type": type, "cache-control": "public, max-age=2592000, immutable", "x-content-type-options": "nosniff" } });
}
