-- Auto-enregistrement du visage : chacun peut enregistrer son visage après avoir accepté la lettre de consentement.
-- La demande reste en attente jusqu'à la validation des RH ou de l'administration ; seule une demande validée
-- devient l'empreinte utilisée pour la reconnaissance (face_templates). Les photos ne servent qu'à la validation.
CREATE TABLE face_requests (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  embedding BLOB NOT NULL,
  model TEXT NOT NULL,
  samples INTEGER NOT NULL,
  consent_version TEXT NOT NULL,
  consent_at TEXT NOT NULL,
  photo_count INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  review_note TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX idx_face_requests_user ON face_requests(user_id, status);
-- Version de la lettre acceptée (NULL : enregistrement fait par l'admin avec accord écrit).
ALTER TABLE face_templates ADD COLUMN consent_version TEXT;
