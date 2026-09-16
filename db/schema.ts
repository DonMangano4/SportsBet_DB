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
