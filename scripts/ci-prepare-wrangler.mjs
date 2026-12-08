// Prépare wrangler.jsonc sur le serveur de déploiement (jamais commité) :
// injecte l'identifiant D1 et les variables Access venues de GitHub.
//   D1_ID=… CF_ACCESS_TEAM_DOMAIN=… CF_ACCESS_AUD=… ADMIN_EMAIL=… node scripts/ci-prepare-wrangler.mjs [wrangler.jsonc]
import { readFileSync, writeFileSync } from "node:fs";

const PLACEHOLDER_ID = "00000000-0000-4000-8000-000000000000";

export function prepareWrangler(text, values) {
  let out = text;
  if (values.D1_ID) {
    if (!/^[0-9a-f-]{36}$/i.test(values.D1_ID)) throw new Error("Identifiant D1 invalide.");
    if (!out.includes(PLACEHOLDER_ID)) throw new Error("Emplacement de database_id introuvable dans wrangler.jsonc.");
    out = out.replace(PLACEHOLDER_ID, values.D1_ID);
  }
  for (const key of ["CF_ACCESS_TEAM_DOMAIN", "CF_ACCESS_AUD", "ADMIN_EMAIL"]) {
    const value = (values[key] ?? "").trim();
    if (!value) continue;
    const pattern = new RegExp(`("${key}"\\s*:\\s*)"[^"]*"`);
    if (!pattern.test(out)) throw new Error(`Variable ${key} introuvable dans wrangler.jsonc.`);
    out = out.replace(pattern, (_, head) => `${head}${JSON.stringify(value)}`);
  }
  return out;
}

if (process.argv[1]?.endsWith("ci-prepare-wrangler.mjs")) {
  const file = process.argv[2] ?? "wrangler.jsonc";
  writeFileSync(file, prepareWrangler(readFileSync(file, "utf8"), process.env));
  console.log(`${file} préparé (D1 ${process.env.D1_ID ? "injecté" : "inchangé"}).`);
}
