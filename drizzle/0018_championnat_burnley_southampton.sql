-- Capture du 09/12/2026 : le championnat n'avait pas été reconnu (domicile/extérieur inversés par la lecture de l'image).
UPDATE selections SET league = 'Championship'
WHERE (league IS NULL OR league = '') AND event_name LIKE '%Burnley%' AND event_name LIKE '%Southampton%';
