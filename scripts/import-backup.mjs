// Transforme la sauvegarde JSON de l'ancien site (adresse /api/tickets) en fichier SQL pour la base D1 Cloudflare.
//   node scripts/import-backup.mjs sauvegarde.json            -> écrit import-backup.sql
//   npx wrangler d1 execute DB --remote --file import-backup.sql
// À lancer sur une base NEUVE, avant la première visite du site. Les identifiants d'origine sont conservés.
import { readFileSync, writeFileSync } from "node:fs";

const TICKET_COLUMNS = ["id", "owner_email", "external_id", "ticket_date", "ticket_time", "title", "sport", "status", "total_odds", "stake", "source", "note", "created_at"];
const SELECTION_COLUMNS = ["id", "ticket_id", "sort_order", "sport", "league", "event_name", "market_type", "direction", "line", "selection_label", "odds", "status", "score", "referee", "confidence", "value_score", "rationale", "builder_components", "model_probability", "market_probability", "odds_taken", "closing_odds"];

export function sqlValue(value) {
  if (value === undefined || value === null) return "NULL";
  if (typeof value === "number") { if (!Number.isFinite(value)) throw new Error("nombre invalide"); return String(value); }
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replaceAll("'", "''")}'`;
}

export function buildImportSql(tickets) {
  if (!Array.isArray(tickets)) throw new Error("La sauvegarde doit être la liste de tickets renvoyée par /api/tickets.");
  const lines = ["-- Import MatchLens généré par scripts/import-backup.mjs", "PRAGMA foreign_keys = ON;"];
  for (const ticket of tickets) {
    for (const column of ["id", "owner_email", "ticket_date", "title", "total_odds"]) {
      if (ticket[column] === undefined || ticket[column] === null) throw new Error(`Ticket sans « ${column} » : sauvegarde incomplète.`);
    }
    lines.push(`INSERT OR IGNORE INTO tickets (${TICKET_COLUMNS.join(", ")}) VALUES (${TICKET_COLUMNS.map((c) => sqlValue(ticket[c])).join(", ")});`);
    for (const selection of ticket.selections ?? []) {
      const row = { ...selection, ticket_id: ticket.id, builder_components: Array.isArray(selection.builder_components) && selection.builder_components.length ? JSON.stringify(selection.builder_components) : null };
      lines.push(`INSERT OR IGNORE INTO selections (${SELECTION_COLUMNS.join(", ")}) VALUES (${SELECTION_COLUMNS.map((c) => sqlValue(row[c])).join(", ")});`);
    }
  }
  return `${lines.join("\n")}\n`;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("import-backup.mjs")) {
  const [input, output = "import-backup.sql"] = process.argv.slice(2);
  if (!input) { console.error("Usage : node scripts/import-backup.mjs sauvegarde.json [sortie.sql]"); process.exit(64); }
  const tickets = JSON.parse(readFileSync(input, "utf8"));
  writeFileSync(output, buildImportSql(tickets));
  console.log(`${tickets.length} ticket(s) → ${output}`);
}
