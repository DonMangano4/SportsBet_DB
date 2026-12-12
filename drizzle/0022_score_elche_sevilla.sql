-- Elche 0-0 Séville (11/12/2026) : score affiché 0-0 au lieu de « 0 but ».
UPDATE selections SET score = '0-0'
WHERE event_name LIKE '%Elche%' AND line = 0.5 AND score = '0 but'
  AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date >= '2026-12-10');
