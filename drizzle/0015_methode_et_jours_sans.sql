-- Distinction ticket « validé par la méthode » / « hors méthode » + jours sans combiné saisis depuis le site.
ALTER TABLE tickets ADD COLUMN method TEXT NOT NULL DEFAULT 'validated';
UPDATE tickets SET method = 'off_method' WHERE external_id = 'manuel-2026-12-08';
CREATE TABLE IF NOT EXISTS no_bet_days (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_email TEXT NOT NULL,
  day TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_no_bet_days_owner_day ON no_bet_days (owner_email, day);
