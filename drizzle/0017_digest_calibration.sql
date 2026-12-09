-- Suivi du digest du matin : score de solidité, validation, identité de la ligne PropLine (pour relever la cote de clôture).
ALTER TABLE shadow_picks ADD COLUMN solidity INTEGER;
ALTER TABLE shadow_picks ADD COLUMN validated INTEGER;
ALTER TABLE shadow_picks ADD COLUMN meta TEXT;
