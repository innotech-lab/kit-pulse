-- Taches dans l'agenda : creneau horaire facultatif (heure locale HH:MM, les deux ou aucune).
-- Sans creneau, la tache s'affiche en haut de la journee ; sans echeance, chaque jour jusqu'a ce qu'elle soit terminee.
ALTER TABLE tasks ADD COLUMN start_time TEXT CHECK (start_time IS NULL OR start_time GLOB '[0-2][0-9]:[0-5][0-9]');
ALTER TABLE tasks ADD COLUMN end_time TEXT CHECK (end_time IS NULL OR end_time GLOB '[0-2][0-9]:[0-5][0-9]');
CREATE INDEX idx_tasks_open ON tasks(assignee_id, status, work_date);
