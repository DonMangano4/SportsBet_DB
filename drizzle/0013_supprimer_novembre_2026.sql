-- Supprime tous les tickets de novembre 2026 à la demande du propriétaire.
DELETE FROM selections WHERE ticket_id IN (SELECT id FROM tickets WHERE ticket_date >= '2026-11-01' AND ticket_date < '2026-12-01');
DELETE FROM tickets WHERE ticket_date >= '2026-11-01' AND ticket_date < '2026-12-01';
