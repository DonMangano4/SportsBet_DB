-- Supprime le combiné Y1 (« Zico 1 », 29/10/2026) à la demande du propriétaire.
DELETE FROM selections WHERE ticket_id IN (SELECT id FROM tickets WHERE external_id = 'series-y1-2026-10-29');
DELETE FROM tickets WHERE external_id = 'series-y1-2026-10-29';
