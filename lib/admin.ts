import { env } from "cloudflare:workers";

// Définir ADMIN_EMAIL dans les variables d'environnement du site (Cloudflare / Sites).
// Le repli ci-dessous évite de bloquer l'accès tant que la variable n'existe pas ;
// une fois ADMIN_EMAIL configurée, il peut être supprimé pour retirer l'adresse du dépôt.
const FALLBACK_ADMIN_EMAIL = "mangano.anthony4@gmail.com";

export function adminEmail(): string {
  const configured = (env as unknown as { ADMIN_EMAIL?: string }).ADMIN_EMAIL;
  return (configured?.trim() || FALLBACK_ADMIN_EMAIL).toLowerCase();
}

export function isAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === adminEmail();
}
