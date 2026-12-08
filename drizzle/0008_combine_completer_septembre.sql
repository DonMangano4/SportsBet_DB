-- Adversaires et ligues manquants (calendrier des matchs, puis résultats publiés). N'agit que sur les lignes encore incomplètes.
UPDATE selections SET league = 'Jupiler Pro League' WHERE event_name = 'RSC Anderlecht – KV Kortrijk' AND league IS NULL AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-09-03');
UPDATE selections SET league = 'Super League grecque' WHERE event_name = 'Volos NFC – Olympiacos' AND league IS NULL AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-09-05');
UPDATE selections SET league = 'La Liga' WHERE event_name = 'Valence CF – FC Barcelona' AND league IS NULL AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-09-06');
UPDATE selections SET league = 'Jupiler Pro League' WHERE event_name = 'RSC Anderlecht – KRC Genk' AND league IS NULL AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-09-06');
UPDATE selections SET league = 'Saudi Pro League' WHERE event_name = 'Al-Hilal SFC – NEOM SC' AND league IS NULL AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-09-07');
UPDATE selections SET event_name = 'FC Barcelona – Feyenoord', league = 'Ligue des champions' WHERE event_name = 'FC Barcelona' AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-09-09');
UPDATE selections SET event_name = 'Paris Saint-Germain – Slovan Bratislava', league = 'Ligue des champions' WHERE event_name = 'Paris Saint-Germain' AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-09-09');
UPDATE selections SET event_name = 'Liverpool FC – Atlético Madrid', league = 'Ligue des champions' WHERE event_name = 'Liverpool FC' AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-09-09');
UPDATE selections SET event_name = 'FC Bayern München – Bodø/Glimt', league = 'Ligue des champions' WHERE event_name = 'FC Bayern München' AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-09-10');
UPDATE selections SET event_name = 'Pologne – Portugal' WHERE event_name = 'Pologne' AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-09-10');
UPDATE selections SET event_name = 'Italie – Suède' WHERE event_name = 'Italie' AND ticket_id IN (SELECT id FROM tickets WHERE ticket_date = '2026-09-10');
