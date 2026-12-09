-- Triple du 08/12/2026 joué sur Betano, mise réelle 50 €, gagné (résultat communiqué par l'utilisateur). Non validé par le scan. Idempotent.
INSERT OR IGNORE INTO tickets (owner_email, external_id, ticket_date, title, sport, status, total_odds, stake, source, note, created_at)
VALUES ('mangano.anthony4@gmail.com', 'manuel-2026-12-08', '2026-12-08', 'Combiné du 08/12', 'Football', 'won', 2.07, 50, 'manual', 'Étiquette : non validé par le scan (jour sans combiné validé). Mise réelle 50 €. Scores non renseignés.', '2026-12-09T05:20:00.000Z');
INSERT INTO selections (ticket_id, sort_order, sport, event_name, league, market_type, direction, line, selection_label, odds, status)
SELECT t.id, 1, 'Football', 'SSC Napoli – Club Brugge', 'Ligue des champions', 'Buts équipe', 'Plus de', 0.5, 'Club Brugge +0,5 but', 1.21, 'won'
FROM tickets t WHERE t.owner_email = 'mangano.anthony4@gmail.com' AND t.external_id = 'manuel-2026-12-08'
  AND NOT EXISTS (SELECT 1 FROM selections s WHERE s.ticket_id = t.id);
INSERT INTO selections (ticket_id, sort_order, sport, event_name, league, market_type, direction, line, selection_label, odds, status)
SELECT t.id, 2, 'Football', 'Millwall FC – Sheffield United', 'Championship', 'Buts match', 'Plus de', 1.5, 'Plus de 1,5 but dans le match', 1.33, 'won'
FROM tickets t WHERE t.owner_email = 'mangano.anthony4@gmail.com' AND t.external_id = 'manuel-2026-12-08'
  AND (SELECT COUNT(*) FROM selections s WHERE s.ticket_id = t.id) = 1;
INSERT INTO selections (ticket_id, sort_order, sport, event_name, league, market_type, direction, line, selection_label, odds, status)
SELECT t.id, 3, 'Football', 'West Ham United – Middlesbrough FC', 'Championship', 'Buts équipe', 'Plus de', 0.5, 'Middlesbrough +0,5 but', 1.29, 'won'
FROM tickets t WHERE t.owner_email = 'mangano.anthony4@gmail.com' AND t.external_id = 'manuel-2026-12-08'
  AND (SELECT COUNT(*) FROM selections s WHERE s.ticket_id = t.id) = 2;
