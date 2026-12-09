-- Nouvelle série « joueurs italiens » : le combiné du 07/12 devient A1 (Albertini 1), celui du 08/12 A2 (Albertini 2).
-- La série passera à B (Baggio) au premier ticket perdu.
UPDATE tickets SET title = 'Combiné A1' WHERE external_id = 'manuel-2026-12-07';
UPDATE tickets SET title = 'Combiné A2' WHERE external_id = 'manuel-2026-12-08';
