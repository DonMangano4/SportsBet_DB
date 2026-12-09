-- Scores du triple du 08/12 (ESPN, Sky Sports, EFL) : score de l'équipe choisie en premier, comme les autres tickets ; total pour le marché « buts du match ».
UPDATE selections SET score = '1-2' WHERE event_name = 'SSC Napoli – Club Brugge' AND ticket_id IN (SELECT id FROM tickets WHERE external_id = 'manuel-2026-12-08');
UPDATE selections SET score = '2-2' WHERE event_name = 'Millwall FC – Sheffield United' AND ticket_id IN (SELECT id FROM tickets WHERE external_id = 'manuel-2026-12-08');
UPDATE selections SET score = '2-0' WHERE event_name = 'West Ham United – Middlesbrough FC' AND ticket_id IN (SELECT id FROM tickets WHERE external_id = 'manuel-2026-12-08');
UPDATE tickets SET note = 'Étiquette : non validé par le scan (jour sans combiné validé). Mise réelle 50 €, retour ≈ 103,50 €. Résultats : Napoli 2-1 Club Bruges, Millwall 2-2 Sheffield United, West Ham 0-2 Middlesbrough.' WHERE external_id = 'manuel-2026-12-08';
