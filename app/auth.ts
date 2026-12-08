import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { checkAccessJwt, normalizeTeamDomain, resolveDevUser, verifyAccessJwt } from "@/lib/access-jwt";

export type AppUser = { displayName: string; email: string; fullName: string | null };

type AuthVars = { CF_ACCESS_TEAM_DOMAIN?: string; CF_ACCESS_AUD?: string; AUTH_MODE?: string; DEV_USER_EMAIL?: string };
const JWT_HEADER = "cf-access-jwt-assertion";

/** Utilisateur authentifié par Cloudflare Access, ou null. Refus par défaut si la configuration manque. */
export async function getUser(): Promise<AppUser | null> {
  const vars = env as unknown as AuthVars;
  const requestHeaders = await headers();

  const dev = resolveDevUser(vars, requestHeaders.get("host"));
  if (dev) return { displayName: "Aperçu local", email: dev.email, fullName: null };

  const identity = await verifyAccessJwt(requestHeaders.get(JWT_HEADER), {
    teamDomain: vars.CF_ACCESS_TEAM_DOMAIN, audience: vars.CF_ACCESS_AUD,
  });
  return identity ? { displayName: identity.email, email: identity.email, fullName: null } : null;
}

export const SIGN_OUT_PATH = "/cdn-cgi/access/logout";

export function accessConfigured(): boolean {
  const vars = env as unknown as AuthVars;
  return Boolean(String(vars.CF_ACCESS_TEAM_DOMAIN ?? "").split(/[,\s]+/).some((value) => normalizeTeamDomain(value)) && vars.CF_ACCESS_AUD);
}

/** Pourquoi l'accès est refusé (code + détail sans secret), pour la page « Accès refusé ». */
export async function getAccessDenialReason(): Promise<{ reason: string; detail?: string }> {
  const vars = env as unknown as AuthVars;
  const requestHeaders = await headers();
  const result = await checkAccessJwt(requestHeaders.get(JWT_HEADER), { teamDomain: vars.CF_ACCESS_TEAM_DOMAIN, audience: vars.CF_ACCESS_AUD });
  return result.ok ? { reason: "OK", detail: "Le jeton est valide : recharge la page." } : { reason: result.reason, detail: result.detail };
}
