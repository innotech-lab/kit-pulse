# Base de données

SQLite, via le module `node:sqlite` intégré à Node : aucun serveur de base à installer. Un fichier par environnement (`data/kit-pulse.db` par défaut, jamais versionné).

## Une base identique pour tout le monde

- La base se construit **uniquement** depuis `db/migrations/*.sql` (le schéma) et `db/seed/*.ts` (les données fictives de développement).
- `npm run db:reset` efface et reconstruit la base locale : mêmes tables, mêmes lignes, mêmes ID, mêmes empreintes de mot de passe pour tous. Arrêtez l’API avant (fichier verrouillé sinon). Interdit en production.
- `npm run db:verify` reconstruit une base en mémoire et la compare à `db/fingerprint.json` (empreinte du schéma et des données, nombre de lignes par table). C’est l’une des étapes de `npm run check`.
- Les tests utilisent toujours une base neuve en mémoire : ils n’abîment jamais votre base locale.

## Les migrations

- Les fichiers sont appliqués dans l’ordre de leur nom ; chaque migration appliquée est enregistrée dans `schema_migrations` avec sa somme de contrôle SHA-256.
- **Une migration appliquée ne se modifie jamais.** Si son contenu change, l’API refuse de démarrer : « … a été modifiée après application. Annuler la modification et créer une NOUVELLE migration. »
- L’API applique les migrations manquantes **à chaque démarrage** (`migrate(db)` dans `server.ts`). En production, redémarrer le service suffit après un déploiement.

### Modifier le schéma

1. Ouvrir un ticket pour Daniel : table, colonnes, type, raison, données existantes à reprendre.
2. Créer **un nouveau fichier** avec le numéro suivant : `db/migrations/0010_<description>.sql`. Préférer `ALTER TABLE … ADD COLUMN …` avec une valeur par défaut : une migration ne doit jamais perdre de données.
3. Mettre à jour le seed si nécessaire, puis `npm run db:fingerprint` pour régénérer `db/fingerprint.json`, et annoncer à l’équipe : « faites `npm run db:reset` ».
4. Vérifier que la migration s’applique sur une **copie** de la base de production avant la mise en ligne (voir [DEPLOIEMENT.md](DEPLOIEMENT.md)).

Un changement de seed suit la même règle : proposé par la personne responsable du fichier, empreinte régénérée par Daniel.

## Les tables

| Migration | Tables / colonnes | Contenu |
|---|---|---|
| `0001_init` | `users`, `sessions`, `networks`, `network_macs`, `devices`, `punch_challenges`, `punches`, `punch_rejections`, `work_schedule`, `holidays`, `justifications`, `tasks`, `task_updates`, `availability`, `events`, `audit_log` | Socle : comptes, sessions, pointages, horaires, justifications, tâches, statuts, agenda, journal |
| `0002_jours_feries_burundi` | `holidays` (lignes) | Jours fériés du Burundi |
| `0003_reglages` | `settings` | Réglages clé-valeur (domaine e-mail, position et rayon du KiT Hub…) |
| `0004_validation_arrivees` | `punches.review_*`, `photo_file` | Validation des arrivées par les RH, photo |
| `0005_pointage_web` | `web_devices`, `device_passkeys`, `face_templates`, `notifications`, verdicts dans `punches` | Pointage depuis le navigateur ou le téléphone : appareil, lieu, visage ; notifications |
| `0006_conges` | `leaves` | Demandes de congé et décisions |
| `0007_taches_agenda` | `tasks.start_time`, `end_time` | Créneaux horaires des tâches dans l’agenda |
| `0008_push_mobile` | `push_tokens` | Jetons Expo des téléphones pour les notifications push |
| `0009_visage_autonome` | `face_requests`, `face_templates.consent_version` | Enregistrements du visage faits par la personne, en attente de validation |

Le détail de chaque colonne est dans le fichier SQL de la migration.

## Règles de données

- Dates-heures en **UTC** (`2026-12-01T06:08:00.000Z`) ; `work_date` est le **jour local** de Bujumbura (`2026-12-01`).
- Retards, absences et journées ne sont **pas stockés** : ils sont calculés à la lecture (pointages + horaire + fériés + congés + justifications acceptées).
- Les mots de passe sont stockés hachés, jamais en clair.
- Aucune photo d’enregistrement du visage n’est conservée : seulement l’empreinte (128 nombres). Les photos d’arrivée sont supprimées après 7 jours, celles des demandes de visage après la décision.
- Aucune donnée réelle dans le seed, les tests ou les captures d’écran de PR.

## Sauvegardes

`npm run db:backup` fait une copie cohérente sans arrêter l’API (`VACUUM INTO`), dans `./backups` (30 copies gardées). Réglable avec `BACKUP_DIR` et `BACKUP_KEEP`. En production, une sauvegarde est faite **avant chaque déploiement**. Restaurer = arrêter le service, remplacer `data/kit-pulse.db` par la copie, redémarrer.

## Premier administrateur (nouvelle installation)

```sh
ADMIN_BADGE=… ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… npm run admin:create
```

Le mot de passe fait au moins 10 caractères. Passer ces variables dans la session du terminal, jamais dans un fichier versionné.
