import { env } from "cloudflare:workers";
import { crestQueries, crestSlug, logosCountry, pickBadge, pickFootballLogo } from "@/lib/crest";

const MAX_BYTES = 400_000;
const RETRY_AFTER_MS = 15 * 60_000;

function toBase64(bytes: Uint8Array) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
function fromBase64(text: string) {
  const bin = atob(text);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function download(url: string): Promise<{ type: string; bytes: Uint8Array } | null> {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { "user-agent": "MatchLens/1.0 (crest cache)" } }).catch(() => null);
  if (!response?.ok) return null;
  const type = response.headers.get("content-type") ?? "";
  if (!/^image\/(png|jpeg|webp|svg\+xml)/.test(type)) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return bytes.length && bytes.length <= MAX_BYTES ? { type: type.split(";")[0], bytes } : null;
}

const countryPages = new Map<string, { at: number; html: string }>();
async function footballLogosPage(country: string) {
  const hit = countryPages.get(country);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.html;
  const response = await fetch(`https://football-logos.cc/${country}/`, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "MatchLens/1.0 (crest cache)" } }).catch(() => null);
  const html = response?.ok ? await response.text().catch(() => "") : "";
  if (html) countryPages.set(country, { at: Date.now(), html });
  return html;
}

async function fetchCrest(team: string, countryCode?: string): Promise<{ type: string; bytes: Uint8Array; source: string } | null> {
  // 1) football-logos.cc (page du pays du championnat), 2) TheSportsDB.
  const country = logosCountry(countryCode);
  if (country) {
    const url = pickFootballLogo(await footballLogosPage(country), team);
    const file = url ? await download(url) : null;
    if (file) return { ...file, source: url! };
  }
  for (const query of crestQueries(team)) {
    const search = await fetch(`https://www.thesportsdb.com/api/v1/json/3/searchteams.php?t=${encodeURIComponent(query)}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    const payload = search?.ok ? await search.json().catch(() => null) : null;
    const badge = pickBadge(payload, team);
    if (!badge) continue;
    const file = await download(`${badge}/medium`) ?? await download(badge);
    if (file) return { ...file, source: badge };
  }
  return null;
}

/** Écusson en cache (D1), sinon recherché sur Internet puis mis en cache. null = introuvable (réessayé après 24 h). */
export async function ensureCrest(team: string, countryCode?: string): Promise<{ type: string; bytes: Uint8Array } | null> {
  const slug = crestSlug(team);
  if (!slug) return null;
  const row = await env.DB.prepare("SELECT content_type, data, created_at FROM club_crests WHERE slug = ?").bind(slug).first<{ content_type: string | null; data: string | null; created_at: string }>();
  if (row?.data) return { type: row.content_type ?? "image/png", bytes: fromBase64(row.data) };
  if (row && Date.now() - Date.parse(row.created_at) < RETRY_AFTER_MS) return null;
  const found = await fetchCrest(team, countryCode);
  await env.DB.prepare("INSERT INTO club_crests (slug, team, content_type, data, source, created_at) VALUES (?, ?, ?, ?, ?, ?) "
    + "ON CONFLICT(slug) DO UPDATE SET content_type = excluded.content_type, data = excluded.data, source = excluded.source, created_at = excluded.created_at")
    .bind(slug, team, found?.type ?? null, found ? toBase64(found.bytes) : null, found?.source ?? null, new Date().toISOString()).run();
  return found ? { type: found.type, bytes: found.bytes } : null;
}

/** Au moment de l'upload : prépare les écussons des équipes lues, sans jamais bloquer ni échouer. */
export async function prewarmCrests(legs: Array<{ eventName: string; sport?: string }>) {
  const teams = new Set<string>();
  for (const leg of legs) {
    if (/volley/i.test(leg.sport ?? "")) continue;
    for (const team of leg.eventName.split(/\s+[–-]\s+/).map((t) => t.trim()).filter(Boolean)) teams.add(team);
  }
  await Promise.race([Promise.allSettled([...teams].slice(0, 6).map((team) => ensureCrest(team))), new Promise((resolve) => setTimeout(resolve, 8000))]);
}
