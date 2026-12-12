-- Corrections signalées par Anthony le 11/12/2026.
-- Burnley +0,5 but équipe : match 2-2 -> gagné.
UPDATE selections SET status = 'won', score = '2-2'
WHERE (event_name LIKE '%Burnley%' OR selection_label LIKE '%Burnley%') AND line = 0.5
  AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date >= '2026-12-08');
--> statement-breakpoint
-- Liverpool +1,5 but équipe : défaite 1-2 (un seul but) -> perdu.
UPDATE selections SET status = 'lost', score = '1-2'
WHERE (event_name LIKE '%Liverpool%' OR selection_label LIKE '%Liverpool%') AND line = 1.5
  AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date >= '2026-12-08');
--> statement-breakpoint
-- Elche–Séville est un match de Liga (la capture écrivait « Séville », absent du calendrier qui dit « Sevilla »).
UPDATE selections SET league = 'La Liga'
WHERE event_name LIKE '%Elche%' AND (event_name LIKE '%S_ville%' OR event_name LIKE '%Sevilla%');
--> statement-breakpoint
UPDATE shadow_picks SET league = 'La Liga'
WHERE event_name LIKE '%Elche%' AND (event_name LIKE '%S_ville%' OR event_name LIKE '%Sevilla%');
--> statement-breakpoint
-- Statut des tickets concernés : même règle que le site (perdu dès qu'une jambe est perdue ; gagné quand toutes sont gagnées).
UPDATE tickets SET status = 'lost'
WHERE ticket_date >= '2026-12-08' AND id IN (SELECT ticket_id FROM selections WHERE status = 'lost');
--> statement-breakpoint
UPDATE tickets SET status = 'won'
WHERE status = 'pending' AND ticket_date >= '2026-12-08' AND id IN
  (SELECT ticket_id FROM selections GROUP BY ticket_id HAVING SUM(status = 'won') > 0 AND SUM(status NOT IN ('won', 'void')) = 0);
