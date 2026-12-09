-- Cache des écussons récupérés automatiquement au moment de l'upload (data = image en base64 ; NULL = introuvable, réessayé après 24 h).
CREATE TABLE IF NOT EXISTS club_crests (
  slug TEXT PRIMARY KEY,
  team TEXT NOT NULL,
  content_type TEXT,
  data TEXT,
  source TEXT,
  created_at TEXT NOT NULL
);
