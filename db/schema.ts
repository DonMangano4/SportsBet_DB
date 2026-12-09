import { integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const tickets = sqliteTable("tickets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerEmail: text("owner_email").notNull(),
  externalId: text("external_id"),
  ticketDate: text("ticket_date").notNull(),
  ticketTime: text("ticket_time"),
  title: text("title").notNull(),
  sport: text("sport").notNull().default("Football"),
  status: text("status").notNull().default("pending"),
  totalOdds: real("total_odds").notNull(),
  stake: real("stake"),
  source: text("source").notNull().default("manual"),
  // validated = ticket issu de la méthode (scan + analyse) ; off_method = joué hors méthode, suivi à part.
  method: text("method").notNull().default("validated"),
  note: text("note"),
  createdAt: text("created_at").notNull(),
}, (table) => ({
  ownerExternalId: uniqueIndex("idx_tickets_owner_external_id").on(table.ownerEmail, table.externalId),
}));

export const selections = sqliteTable("selections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ticketId: integer("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull(),
  sport: text("sport").notNull(),
  league: text("league"),
  eventName: text("event_name").notNull(),
  marketType: text("market_type").notNull(),
  direction: text("direction"),
  line: real("line"),
  selectionLabel: text("selection_label").notNull(),
  odds: real("odds").notNull(),
  status: text("status").notNull().default("pending"),
  score: text("score"),
  referee: text("referee"),
  confidence: integer("confidence"),
  valueScore: integer("value_score"),
  rationale: text("rationale"),
  builderComponents: text("builder_components"),
  // Mesure de la méthode : probabilité du modèle (A) et du marché dévigé (B) au moment du pari,
  // cote réellement prise et cote de clôture (CLV). Tous optionnels : NULL = non enregistré.
  modelProbability: real("model_probability"),
  marketProbability: real("market_probability"),
  oddsTaken: real("odds_taken"),
  closingOdds: real("closing_odds"),
});

export const lessons = sqliteTable("lessons", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerEmail: text("owner_email").notNull(),
  selectionId: integer("selection_id").references(() => selections.id, { onDelete: "cascade" }),
  category: text("category").notNull(),
  note: text("note"),
  createdAt: text("created_at").notNull(),
});

export const historyImports = sqliteTable("history_imports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerEmail: text("owner_email").notNull(),
  importKey: text("import_key").notNull(),
  importedAt: text("imported_at").notNull(),
}, (table) => ({
  ownerImportKey: uniqueIndex("idx_history_imports_owner_key").on(table.ownerEmail, table.importKey),
}));

// Picks suivis sans être joués (shortlist du jour + candidats du scan) : base du paper trading.
export const shadowPicks = sqliteTable("shadow_picks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerEmail: text("owner_email").notNull(),
  pickKey: text("pick_key").notNull(),
  pickDate: text("pick_date").notNull(),
  source: text("source").notNull().default("shortlist"),
  sport: text("sport").notNull(),
  league: text("league"),
  eventId: text("event_id"),
  eventName: text("event_name").notNull(),
  marketType: text("market_type").notNull(),
  direction: text("direction"),
  line: real("line"),
  selectionLabel: text("selection_label").notNull(),
  odds: real("odds").notNull(),
  status: text("status").notNull().default("pending"),
  modelProbability: real("model_probability"),
  marketProbability: real("market_probability"),
  closingOdds: real("closing_odds"),
  kickoff: text("kickoff"),
  createdAt: text("created_at").notNull(),
  settledAt: text("settled_at"),
  solidity: integer("solidity"),
  validated: integer("validated"),
  meta: text("meta"),
}, (table) => ({
  ownerPickKey: uniqueIndex("idx_shadow_picks_owner_key").on(table.ownerEmail, table.pickKey),
}));

// Jours où aucun combiné n'est validé (« jour sans »), saisis depuis l'interface.
export const noBetDays = sqliteTable("no_bet_days", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerEmail: text("owner_email").notNull(),
  day: text("day").notNull(),
  reason: text("reason"),
  createdAt: text("created_at").notNull(),
}, (table) => ({
  ownerDay: uniqueIndex("idx_no_bet_days_owner_day").on(table.ownerEmail, table.day),
}));

export const clubCrests = sqliteTable("club_crests", {
  slug: text("slug").primaryKey(),
  team: text("team").notNull(),
  contentType: text("content_type"),
  data: text("data"),
  source: text("source"),
  createdAt: text("created_at").notNull(),
});
