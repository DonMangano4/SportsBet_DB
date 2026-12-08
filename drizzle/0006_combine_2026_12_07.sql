-- Combiné du 07/12/2026 (saisi depuis les cotes données par l'utilisateur). Idempotent : l'identifiant externe est unique.
INSERT OR IGNORE INTO tickets (owner_email, external_id, ticket_date, title, sport, status, total_odds, stake, source, note, created_at)
VALUES ('mangano.anthony4@gmail.com', 'manuel-2026-12-07', '2026-12-07', 'Combiné du 07/12', 'Football', 'won', 2.16, 50, 'manual', 'Mise 50 € (mise de base). Adversaires et scores non renseignés.', '2026-12-08T16:40:00.000Z');
INSERT INTO selections (ticket_id, sort_order, sport, event_name, market_type, direction, line, selection_label, odds, status)
SELECT t.id, 1, 'Football', 'Málaga', 'Buts équipe', 'Plus de', 0.5, 'Málaga +0,5 but', 1.7, 'won'
FROM tickets t WHERE t.owner_email = 'mangano.anthony4@gmail.com' AND t.external_id = 'manuel-2026-12-07'
  AND NOT EXISTS (SELECT 1 FROM selections s WHERE s.ticket_id = t.id);
INSERT INTO selections (ticket_id, sort_order, sport, event_name, market_type, direction, line, selection_label, odds, status)
SELECT t.id, 2, 'Football', 'Venezia FC', 'Buts équipe', 'Plus de', 0.5, 'Venezia +0,5 but', 1.27, 'won'
FROM tickets t WHERE t.owner_email = 'mangano.anthony4@gmail.com' AND t.external_id = 'manuel-2026-12-07'
  AND (SELECT COUNT(*) FROM selections s WHERE s.ticket_id = t.id) = 1;
