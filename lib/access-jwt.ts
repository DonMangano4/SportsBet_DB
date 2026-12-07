// Vérification des jetons Cloudflare Access (en-tête « Cf-Access-Jwt-Assertion »).
// Lire l'e-mail dans un en-tête sans vérifier la signature serait falsifiable par n'importe qui
// atteignant directement l'adresse du Worker : ici, tout est vérifié et l'accès est refusé par défaut.

export type AccessConfig = { teamDomain: string; audience: string };
export type AccessIdentity = { email: string };
type Jwk = { kid: string; kty: string; n: string; e: string; alg?: string };
type KeyFetcher = (url: string) => Promise<{ keys: Jwk[] }>;

const KEY_TTL_MS = 10 * 60 * 1000;
const CLOCK_SKEW_SECONDS = 30;
const keyCache = new Map<string, { keys: Jwk[]; fetchedAt: number }>();

export function clearAccessKeyCache() { keyCache.clear(); }

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function parseJson(bytes: Uint8Array): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch { return null; }
}

/** « equipe.cloudflareaccess.com » (sans schéma ni chemin), sinon null. */
export function normalizeTeamDomain(value: string | undefined | null): string | null {
  const domain = (value ?? "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "").toLowerCase();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.cloudflareaccess\.com$/.test(domain) ? domain : null;
}

async function loadKeys(teamDomain: string, fetchKeys: KeyFetcher, forceRefresh: boolean, now: number): Promise<Jwk[]> {
  const cached = keyCache.get(teamDomain);
  if (cached && !forceRefresh && now - cached.fetchedAt < KEY_TTL_MS) return cached.keys;
  const body = await fetchKeys(`https://${teamDomain}/cdn-cgi/access/certs`);
  const keys = Array.isArray(body?.keys) ? body.keys.filter((k) => k && typeof k.kid === "string" && k.kty === "RSA") : [];
  keyCache.set(teamDomain, { keys, fetchedAt: now });
  return keys;
}

const defaultFetcher: KeyFetcher = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`certs ${response.status}`);
  return response.json() as Promise<{ keys: Jwk[] }>;
};

/**
 * Retourne l'identité si, et seulement si, le jeton est authentique, destiné à CETTE application
 * (audience), émis par TON équipe Access (émetteur) et non expiré. Sinon null (échec fermé).
 */
export async function verifyAccessJwt(
  token: string | null | undefined,
  config: { teamDomain: string | null | undefined; audience: string | null | undefined },
  options: { fetchKeys?: KeyFetcher; nowMs?: number } = {},
): Promise<AccessIdentity | null> {
  const teamDomain = normalizeTeamDomain(config.teamDomain);
  const audience = (config.audience ?? "").trim();
  if (!token || !teamDomain || !audience) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !part)) return null;
  try {
    const header = parseJson(base64UrlToBytes(parts[0]));
    const payload = parseJson(base64UrlToBytes(parts[1]));
    if (!header || !payload || header.alg !== "RS256" || typeof header.kid !== "string") return null;

    const nowMs = options.nowMs ?? Date.now();
    const fetchKeys = options.fetchKeys ?? defaultFetcher;
    let keys = await loadKeys(teamDomain, fetchKeys, false, nowMs);
    let jwk = keys.find((key) => key.kid === header.kid);
    if (!jwk) { keys = await loadKeys(teamDomain, fetchKeys, true, nowMs); jwk = keys.find((key) => key.kid === header.kid); }
    if (!jwk) return null;

    const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64UrlToBytes(parts[2]) as BufferSource, signed as BufferSource);
    if (!valid) return null;

    const nowSeconds = Math.floor(nowMs / 1000);
    if (payload.iss !== `https://${teamDomain}`) return null;
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.includes(audience)) return null;
    if (typeof payload.exp !== "number" || payload.exp + CLOCK_SKEW_SECONDS < nowSeconds) return null;
    if (typeof payload.nbf === "number" && payload.nbf - CLOCK_SKEW_SECONDS > nowSeconds) return null;
    if (typeof payload.email !== "string" || !payload.email.includes("@")) return null;
    return { email: payload.email.trim().toLowerCase() };
  } catch {
    return null;
  }
}

/** Mode développement local : jamais actif en production (variable absente) ni hors machine locale. */
export function resolveDevUser(
  vars: { AUTH_MODE?: string; DEV_USER_EMAIL?: string },
  host: string | null | undefined,
): AccessIdentity | null {
  if (vars.AUTH_MODE !== "dev") return null;
  const email = (vars.DEV_USER_EMAIL ?? "").trim().toLowerCase();
  if (!email.includes("@")) return null;
  const hostname = (host ?? "").toLowerCase().replace(/:\d+$/, "");
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" ? { email } : null;
}
