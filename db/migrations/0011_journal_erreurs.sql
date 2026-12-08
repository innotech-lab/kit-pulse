-- Journal des erreurs : chaque fenêtre d'erreur affiche une référence (ex. « Réf. K7F3QA ») qu'on retrouve ici.
-- source = server (refus ou panne vue par l'API), app / web (échec réseau vu par l'appareil, envoyé dès le retour du réseau).
CREATE TABLE error_log (
  id INTEGER PRIMARY KEY,
  ref TEXT NOT NULL,
  at TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('server', 'app', 'web')),
  user_id INTEGER,
  method TEXT,
  path TEXT,
  status INTEGER,
  code TEXT,
  message TEXT,
  detail TEXT,
  client TEXT,
  ip TEXT
);
CREATE INDEX idx_error_log_ref ON error_log(ref);
CREATE INDEX idx_error_log_at ON error_log(at);
