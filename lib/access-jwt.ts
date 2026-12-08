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

export type AccessCheck =
  | { ok: true; identity: AccessIdentity }
  | { ok: false; reason: string; detail?: string };

const fail = (reason: string, detail?: string): AccessCheck => ({ ok: false, reason, detail });

/**
 * Vérifie le jeton et explique l'échec (code de raison + détail non sensible : domaines publics seulement).
 * Échec fermé : toute anomalie donne ok:false.
 */
export async function checkAccessJwt(
  token: string | null | undefined,
  config: { teamDomain: string | null | undefined; audience: string | null | undefined },
  options: { fetchKeys?: KeyFetcher; nowMs?: number } = {},
): Promise<AccessCheck> {
  const allowedDomains = String(config.teamDomain ?? "").split(/[,\s]+/).map((value) => normalizeTeamDomain(value)).filter((value): value is string => Boolean(value));
  const audience = (config.audience ?? "").trim();
  if (allowedDomains.length === 0) return fail("TEAM_DOMAIN_INVALID", "CF_ACCESS_TEAM_DOMAIN doit finir par .cloudflareaccess.com");
  if (!audience) return fail("AUDIENCE_MISSING", "CF_ACCESS_AUD est vide");
  if (!token) return fail("NO_TOKEN", "Aucun jeton Access reçu : la requête n'est pas passée par Cloudflare Access");
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !part)) return fail("TOKEN_MALFORMED");
  try {
    const header = parseJson(base64UrlToBytes(parts[0]));
    const payload = parseJson(base64UrlToBytes(parts[1]));
    if (!header || !payload || header.alg !== "RS256" || typeof header.kid !== "string") return fail("TOKEN_MALFORMED", "algorithme ou identifiant de clé inattendu");

    // Cloudflare peut signer sous l'ancien ou le nouveau nom d'équipe : on accepte uniquement ceux listés dans la configuration.
    const teamDomain = allowedDomains.find((domain) => payload.iss === `https://${domain}`);
    if (!teamDomain) return fail("ISSUER_MISMATCH", `attendu ${allowedDomains.map((d) => `https://${d}`).join(" ou ")}, reçu ${String(payload.iss).slice(0, 80)}`);

    const nowMs = options.nowMs ?? Date.now();
    const fetchKeys = options.fetchKeys ?? defaultFetcher;
    // Les clés sont celles de l'équipe ; l'ancien nom peut répondre 404 sur /certs : on essaie les domaines listés, émetteur d'abord.
    const sources = [teamDomain, ...allowedDomains.filter((domain) => domain !== teamDomain)];
    let jwk: Jwk | undefined;
    let lastError = "";
    for (const forceRefresh of [false, true]) {
      for (const source of sources) {
        try {
          jwk = (await loadKeys(source, fetchKeys, forceRefresh, nowMs)).find((key) => key.kid === header.kid);
        } catch (error) { lastError = error instanceof Error ? error.message.slice(0, 80) : "erreur"; }
        if (jwk) break;
      }
      if (jwk) break;
    }
    if (!jwk) return fail("KEY_UNKNOWN", `Clés introuvables pour ${sources.join(", ")}${lastError ? ` (${lastError})` : ""}`);

    const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64UrlToBytes(parts[2]) as BufferSource, signed as BufferSource);
    if (!valid) return fail("SIGNATURE_INVALID");

    const nowSeconds = Math.floor(nowMs / 1000);
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.includes(audience)) return fail("AUDIENCE_MISMATCH", "la balise d'audience du jeton ne correspond pas à CF_ACCESS_AUD");
    if (typeof payload.exp !== "number" || payload.exp + CLOCK_SKEW_SECONDS < nowSeconds) return fail("TOKEN_EXPIRED");
    if (typeof payload.nbf === "number" && payload.nbf - CLOCK_SKEW_SECONDS > nowSeconds) return fail("TOKEN_NOT_YET_VALID");
    if (typeof payload.email !== "string" || !payload.email.includes("@")) return fail("EMAIL_MISSING");
    return { ok: true, identity: { email: payload.email.trim().toLowerCase() } };
  } catch (error) {
    return fail("VERIFICATION_ERROR", error instanceof Error ? error.message.slice(0, 120) : undefined);
  }
}

/** Retourne l'identité si, et seulement si, le jeton est authentique pour CETTE application ; sinon null. */
export async function verifyAccessJwt(
  token: string | null | undefined,
  config: { teamDomain: string | null | undefined; audience: string | null | undefined },
  options: { fetchKeys?: KeyFetcher; nowMs?: number } = {},
): Promise<AccessIdentity | null> {
  const result = await checkAccessJwt(token, config, options);
  return result.ok ? result.identity : null;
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
