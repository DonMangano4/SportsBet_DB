-- Cannavaro 1 (12/12/2026) : domicile/extérieur inversés + équipe concernée par le +0,5 but.
UPDATE selections SET event_name = 'AC Pisa 1909 – Ascoli Calcio 1898', market_type = 'Buts équipe', direction = 'Plus de', line = 0.5, selection_label = 'Ascoli Calcio 1898 +0,5 but'
WHERE event_name = 'Ascoli Calcio 1898 – AC Pisa 1909' AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-12-12');
--> statement-breakpoint
UPDATE selections SET event_name = 'Mantova FC – Benevento Calcio', market_type = 'Buts équipe', direction = 'Plus de', line = 0.5, selection_label = 'Benevento Calcio +0,5 but'
WHERE event_name = 'Benevento Calcio – Mantova FC' AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-12-12');
--> statement-breakpoint
UPDATE selections SET event_name = 'Alanyaspor – Samsunspor', market_type = 'Buts équipe', direction = 'Plus de', line = 0.5, selection_label = 'Samsunspor +0,5 but'
WHERE event_name = 'Samsunspor – Alanyaspor' AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-12-12');
--> statement-breakpoint
-- Les écussons déjà tentés sans succès pour ces clubs sont relancés.
DELETE FROM club_crests WHERE data IS NULL;
