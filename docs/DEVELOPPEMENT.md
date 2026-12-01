# Développer sur KIT-Pulse

## Poste de travail

| Outil | Version | Remarque |
|---|---|---|
| Node.js | 24 LTS (22.18 minimum) | Exécute directement le TypeScript de l’API |
| Git | récent | Activer le garde-fou : `git config core.hooksPath .githooks` |
| Navigateur | Chrome ou Edge récent | Webcam et géolocalisation pour tester le pointage |
| Téléphone Android | Android 8 ou plus | Seulement pour l’app mobile, voir [MOBILE.md](MOBILE.md) |

Éditeur au choix. Ne pas activer de reformatage automatique de tout le dossier.

## Installation

```sh
npm ci            # dépendances exactes du lockfile (web, API, mobile, contrats)
npm run setup     # crée .env depuis .env.example, construit data/kit-pulse.db, vérifie l’empreinte
```

Puis, dans deux terminaux :

```sh
npm run dev:api   # API sur http://127.0.0.1:4000 (redémarre à chaque modification)
npm run dev:web   # site sur http://127.0.0.1:5173 (rechargement à chaud, /api redirigé vers le port 4000)
```

### Réseau d’entreprise et certificats

Si npm, Node ou l’outil Expo échouent avec `UNABLE_TO_VERIFY_LEAF_SIGNATURE` ou `unable to verify the first certificate`, le réseau inspecte le HTTPS. Faites confiance aux certificats du système, sans jamais désactiver la vérification :

```sh
# Git Bash / macOS / Linux
NODE_OPTIONS=--use-system-ca npm ci
# PowerShell
$env:NODE_OPTIONS="--use-system-ca"; npm ci
```

## Variables d’environnement de l’API

Elles se lisent dans `.env` (copié depuis `.env.example`) ou dans l’environnement du processus. Seul Daniel ajoute une variable à `.env.example`.

| Variable | Défaut | Rôle |
|---|---|---|
| `NODE_ENV` | `development` | `production` sur le serveur : refuse les options de développement, active le push |
| `APP_TIMEZONE` | `Africa/Bujumbura` | Fuseau du jour de travail |
| `API_HOST` / `API_PORT` | `127.0.0.1` / `4000` | Adresse d’écoute. `0.0.0.0` pour être joignable par un téléphone du même Wi-Fi |
| `DATABASE_FILE` | `./data/kit-pulse.db` | Fichier SQLite |
| `PHOTOS_DIR` | `./data/photos` | Photos d’arrivée (gardées 7 jours) et photos des visages en attente de validation |
| `SESSION_TTL_HOURS` | `12` | Durée d’une session |
| `TRUST_PROXY` | vide | `loopback` en production derrière nginx sur la même machine |
| `DEV_AUTO_APPROVE_DEVICES` | `false` (`true` dans `.env.example`) | Développement seulement : appareils web approuvés d’office. Interdit en production (l’API refuse de démarrer) |
| `PUSH_ENABLED` | `false` | Envoie les notifications push hors production (démo sur téléphone). Toujours actif en production |
| `FACE_ENGINE` | moteur actif | `off` désactive la reconnaissance du visage (verdict « indisponible ») |
| `FACE_MATCH_DISTANCE` | `0.5` | Seuil de ressemblance de deux visages (plus petit = plus strict) |
| `FACE_LIVENESS_MIN_YAW` | `0.25` | Rotation minimale de la tête exigée pour prouver qu’il s’agit d’une vraie personne |

Les tests n’envoient jamais de push ni d’appel réseau, quelle que soit la configuration.

## La base locale

- `npm run db:reset` reconstruit `data/kit-pulse.db` depuis `db/migrations` et `db/seed` : mêmes comptes, mêmes ID, même contenu pour tout le monde.
- `npm run db:verify` compare votre base à `db/fingerprint.json`. Si elle diffère, refaites `db:reset`.
- Le seed contient des comptes et des données **fictives** (`…@kitpulse.local`). Aucune donnée réelle ne doit entrer dans le seed ni dans un test.

### Une base de démonstration séparée

Pour faire une démo ou tester l’app mobile sans toucher à votre base de travail, lancez une seconde API sur un autre fichier et un autre port :

```sh
DATABASE_FILE=./data/demo.db PHOTOS_DIR=./data/demo-photos API_HOST=0.0.0.0 API_PORT=4100 node apps/api/src/server.ts
```

Au premier démarrage, la base est créée et migrée. Pour la remplir avec le seed : `DATABASE_FILE=./data/demo.db npm run db:reset`. Ajoutez `PUSH_ENABLED=true` pour recevoir les notifications sur un téléphone de test.

## Tester

```sh
npm run check            # avant chaque PR : types + tests + build du web + empreinte de la base
npm test                 # tests seuls
node --test apps/api/src/modules/leaves/leaves.test.ts   # un seul fichier
```

Mobile : `cd apps/mobile && npx tsc --noEmit && npm test`.

## Ajouter quelque chose : les recettes

### Une route d’API

1. Déclarer la route dans `packages/contracts/src/routes.ts` (module, méthode, chemin, rôles autorisés, ticket, responsable, description). Si elle prend un corps, ajouter son schéma Zod dans `packages/contracts/src/`.
2. L’implémenter dans `apps/api/src/modules/<module>/index.ts` avec `route('post', '/chemin', ({ user, body }) => …)`, et valider le corps avec `parse(MonSchema, body)` (de `core/module.ts`) : une donnée invalide renvoie automatiquement une erreur 400 lisible. Les erreurs métier utilisent `badRequest`, `forbidden`, `notFound`, `conflict` de `core/errors.ts`.
3. Écrire le test dans `apps/api/src/modules/<module>/<module>.test.ts`.
4. `node scripts/api-doc.ts` pour mettre à jour la référence.

### Un nouveau module d’API

Créer `apps/api/src/modules/<nom>/index.ts` dont l’export par défaut est une fonction `(ctx) => router` construite avec `createModule(ctx, '<nom>')` (copier la structure de `modules/leaves`). Il est monté automatiquement sur `/api/<nom>` : aucun fichier central à modifier.

### Une page web

Créer `apps/web/src/features/<nom>/index.tsx` qui exporte par défaut un objet `Feature` (`path`, `label`, `order`, `roles`, `Component`). Elle apparaît automatiquement dans le menu des rôles indiqués. Utiliser `api()` de `core/api.ts` pour appeler le serveur et les composants de `ui/components.tsx`.

### Une notification

Appeler `notify(ctx, [userIds], { kind, title, body, link })` depuis l’API, ou `notifyRoles(ctx, ['ADMIN', 'HR'], {…}, auteurId)` pour prévenir tout un rôle sauf l’auteur. Ajouter le `kind` à `NotificationKind` dans `packages/contracts/src/v2.ts`, et son icône dans le panneau web (`NotificationPeek.tsx`) et mobile. `link` est une ancre (`#conges`, `#visage`…) : le web et le mobile ouvrent la bonne page.

### Un écran mobile

Voir [MOBILE.md](MOBILE.md#ajouter-un-écran).
