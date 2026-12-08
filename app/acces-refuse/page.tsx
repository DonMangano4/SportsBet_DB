import { accessConfigured, getAccessDenialReason } from "../auth";

export const dynamic = "force-dynamic";

export default async function AccessDenied() {
  const configured = accessConfigured();
  const denial = await getAccessDenialReason();
  return (
    <main style={{ maxWidth: 560, margin: "15vh auto", padding: 24, fontFamily: "system-ui, sans-serif", lineHeight: 1.5 }}>
      <h1>Accès refusé</h1>
      {configured ? (
        <p>Aucune session Cloudflare Access valide. Ouvre l'adresse principale du site pour te connecter avec ton e-mail.</p>
      ) : (
        <p>L'authentification n'est pas configurée : définis <code>CF_ACCESS_TEAM_DOMAIN</code> et <code>CF_ACCESS_AUD</code> (voir docs/cloudflare.md). Par sécurité, l'application reste fermée tant qu'ils sont absents.</p>
      )}
      <p style={{ marginTop: 24, fontSize: 13, color: "#666" }}>
        Diagnostic : <code>{denial.reason}</code>{denial.detail ? <> — {denial.detail}</> : null}
      </p>
    </main>
  );
}
