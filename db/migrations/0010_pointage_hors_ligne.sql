-- Pointage hors ligne (app Android) : enregistré sur le téléphone sans réseau, envoyé au retour de la connexion.
-- L'heure retenue (at) est l'heure GPS du téléphone quand elle existe, sinon celle de son horloge ; les RH voient les trois.
ALTER TABLE punches ADD COLUMN offline INTEGER NOT NULL DEFAULT 0 CHECK (offline IN (0, 1));
ALTER TABLE punches ADD COLUMN offline_id TEXT;
ALTER TABLE punches ADD COLUMN device_at TEXT;
ALTER TABLE punches ADD COLUMN gps_at TEXT;
ALTER TABLE punches ADD COLUMN received_at TEXT;
CREATE UNIQUE INDEX idx_punches_offline_id ON punches(offline_id) WHERE offline_id IS NOT NULL;
