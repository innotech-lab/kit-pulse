-- Conges : demande par lettre dans la plateforme, decision des RH ou de l'administration.
-- Les dates accordees (granted_*) peuvent differer des dates demandees. Seul un conge APPROVED compte :
-- ses jours de travail ne sont ni des absences ni des retards (statut LEAVE).
CREATE TABLE leaves (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('ANNUAL','SICK','MATERNITY','PATERNITY','FAMILY','UNPAID','OTHER')),
  start_date TEXT NOT NULL, end_date TEXT NOT NULL, subject TEXT NOT NULL, letter TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
  granted_start TEXT, granted_end TEXT,
  reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT, review_note TEXT,
  created_at TEXT NOT NULL,
  CHECK (start_date <= end_date),
  CHECK (status != 'APPROVED' OR (granted_start IS NOT NULL AND granted_end IS NOT NULL AND granted_start <= granted_end))
) STRICT;
CREATE INDEX idx_leaves_user ON leaves(user_id, status);
CREATE INDEX idx_leaves_granted ON leaves(status, granted_start, granted_end);
