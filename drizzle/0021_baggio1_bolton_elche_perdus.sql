-- Baggio 1 (matchs du 11/12/2026) : Bolton–Wrexham 1-0 (un seul but, +1,5 perdu) et Elche sans but (+0,5 perdu) -> ticket perdu.
UPDATE selections SET status = 'lost', score = '1-0'
WHERE event_name LIKE '%Bolton%' AND line = 1.5 AND status IN ('pending', 'won')
  AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date >= '2026-12-10');
--> statement-breakpoint
UPDATE selections SET status = 'lost', score = '0 but', league = 'La Liga'
WHERE event_name LIKE '%Elche%' AND line = 0.5 AND status IN ('pending', 'won')
  AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date >= '2026-12-10');
--> statement-breakpoint
UPDATE selections SET league = 'Championship'
WHERE event_name LIKE '%Bolton%' AND (league IS NULL OR league = '')
  AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date >= '2026-12-10');
--> statement-breakpoint
UPDATE tickets SET status = 'lost'
WHERE ticket_date >= '2026-12-10' AND id IN (SELECT ticket_id FROM selections WHERE status = 'lost');
