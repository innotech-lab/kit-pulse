# Contribuer à KIT-Pulse

Ce guide explique comment proposer une fonctionnalité ou une correction, de la première ligne de code jusqu’à la mise en production. Lisez-le en entier une fois ; ensuite la [check-list](#check-list-avant-douvrir-une-pull-request) suffit.

## 1. Les branches

| Branche | Rôle | Qui y pousse |
|---|---|---|
| `develop` | Intégration de tout le travail (web, API, mobile). C’est la base de vos branches. | Personne directement : uniquement par Pull Request relue |
| `main` | Ce qui tourne en production sur pulse.kit-hub.com (serveur et site web) | Le responsable de la mise en production, depuis `develop` validé |
| `mobile` | Les versions publiées de l’app Android | Le responsable de la mise en production, depuis `develop` validé, **après** `main` |
| `feature/<TICKET>-<description>` | Votre travail sur une fonctionnalité | Vous |
| `fix/<TICKET>-<description>` | Votre correction | Vous |

Un push sur `mobile` qui touche `apps/mobile/` ou `packages/contracts/` publie l’app automatiquement (voir [MOBILE.md](MOBILE.md#publication-automatique)). Ne poussez jamais sur `mobile`, `main` ou `develop` vous-même.

Activez le garde-fou local une fois par poste ; il refuse un push direct vers `main` et `develop` :

```sh
git config core.hooksPath .githooks
```

## 2. Le cycle d’une contribution

```
ticket → branche depuis develop → code + tests → npm run check → Pull Request vers develop
      → relecture → fusion dans develop → recette → main (serveur) → mobile (app)
```

1. **Un ticket.** Chaque changement part d’un ticket qui dit quoi et pourquoi (identifiant du type `PRES-007`, `LEAVE-004`…). Les tickets existants sont dans la colonne « Ticket » de [API.md](API.md).
2. **Une branche à jour**, courte (une journée de travail, deux au plus) :
   ```sh
   git switch develop && git pull
   git switch -c feature/LEAVE-004-annulation-par-rh
   ```
3. **Le code, dans votre zone** (section 4) et en suivant les conventions (section 5).
4. **Les tests.** Toute règle métier nouvelle a son test (`*.test.ts` à côté du code). Un bug corrigé a un test qui l’aurait attrapé.
5. **La vérification complète**, qui doit passer avant toute PR :
   ```sh
   git fetch && git rebase origin/develop
   npm run check
   npm run owner:check -- VotrePrenom
   ```
6. **La Pull Request vers `develop`**, avec le modèle fourni (ticket, ce qui change, vérifications). Une PR = un ticket. Joignez une capture d’écran pour tout changement visible.
7. **La relecture** par une autre personne. Le relecteur vérifie le comportement, les droits (qui peut appeler la route), les cas limites et les tests, pas seulement le style.
8. **La fusion** dans `develop` (squash ou merge, au choix du relecteur), puis suppression de la branche.

## 3. Messages de commit

En français, au présent, une ligne courte qui commence par la partie touchée :

```
Pointage : la carte de retard propose de justifier directement
API congés : un congé déjà commencé ne peut plus être annulé
Mobile : la photo n'est prise qu'une fois par étape
```

Si un outil d’IA a contribué, ajoutez une ligne `Co-Authored-By:` en fin de message, comme dans l’historique du dépôt.

## 4. Zones de responsabilité

Chaque fichier a **une** personne responsable, définie dans `scripts/ownership.json` (le motif le plus précis gagne). Vous ne modifiez que votre zone ; pour le reste, vous ouvrez un ticket ou demandez à la personne concernée. `npm run owner:check -- VotrePrenom` le vérifie sur votre branche.

| Personne | Zone principale |
|---|---|
| Daniel | Cœur de l’API (`apps/api/src/core`, `app.ts`, `server.ts`), modules `auth`, `users`, `reports` et tout module API non attribué, base de données (`db/`), dépendances (`package.json`, lockfile), configuration TypeScript |
| Dancile | Modules API `attendance` et `justifications` |
| Stany | Modules API `devices` et `presence` |
| Beoline | Modules API `tasks`, `availability`, `audit` |
| Alain | Contrats (`packages/contracts`), module API `agenda`, cœur du web (`apps/web/src/core`) et pages web non attribuées, pages Pointage et Agenda |
| Abigael | Pages web Tâches, Équipe, Présences, Justifications à traiter |
| Francis | App mobile (`apps/mobile`), composants d’interface du web (`apps/web/src/ui`), Tableau de bord, Administration, documentation, scripts, CI |

L’app mobile, les congés, les notifications et le visage ont été ajoutés après le lancement : ils sont couverts par les zones larges ci-dessus et pourront être redistribués en mettant à jour `scripts/ownership.json` (et `.github/CODEOWNERS`, à activer avec les comptes GitHub de chacun).

### Fichiers sensibles

| Fichier | Règle |
|---|---|
| `packages/contracts/` | Seul Alain modifie. Un changement de contrat casse le web, l’API et le mobile en même temps : ticket avec exemple JSON, annonce à l’équipe |
| `db/migrations/`, `db/lib.ts`, `db/fingerprint.json` | Daniel. Voir [BASE-DE-DONNEES.md](BASE-DE-DONNEES.md) |
| `package.json`, `package-lock.json`, `.env.example` | Daniel. Toute nouvelle dépendance est discutée avant (nom, taille, raison). Installer avec `npm ci`, jamais `npm install` sauf pour ajouter une dépendance validée |
| `apps/mobile/app.json`, `eas.json`, plugins natifs | Francis. Un changement natif impose un nouvel APK pour tout le monde (voir [MOBILE.md](MOBILE.md)) |

## 5. Conventions de code

- **TypeScript partout**, strict. L’API est exécutée directement par Node (pas d’étape de build) : pas de syntaxe TypeScript qui nécessite une transpilation (enums, namespaces, paramètres de propriété).
- **Une route = une ligne dans `packages/contracts/src/routes.ts`.** `createModule` refuse toute route absente de cette table et applique les droits qui y sont déclarés. Après avoir ajouté une route : `node scripts/api-doc.ts` pour mettre à jour [API.md](API.md).
- **Validation des entrées avec Zod**, schémas dans `packages/contracts`, partagés par le web et le mobile.
- **SQL toujours paramétré** (`?`), jamais de concaténation.
- **Un module API n’importe jamais l’intérieur d’un autre module**, seulement son `public.ts`.
- **Toute écriture sensible appelle `audit(...)`** (qui, quoi, quand).
- **Les notifications passent par `notify(...)`** (`apps/api/src/core/notify.ts`) : elles apparaissent dans la cloche et partent en push sur les téléphones.
- **Les dates** : stockage en UTC, jour de travail (`work_date`) en heure locale de Bujumbura, affichage en 24 h (`08:00`, `17:00`). Durées affichées « 30 min », « 1 h 05 ».
- **L’heure vient du serveur, jamais de l’appareil.** Dans le web et l’app, n’utilisez pas `new Date()`, `Date.now()`, `getHours()` ni `toLocaleTimeString()` pour l’heure courante ou pour afficher un instant : passez par `packages/contracts/src/clock.ts` (`serverNow()`, `siteDay()`, `siteTime()`, `siteFormat()`, `siteInstant()` pour convertir une heure saisie en instant, `siteLocalNow()` pour les calendriers). Un PC en retard d’une heure ou réglé sur un autre fuseau afficherait sinon de fausses heures.
- **L’interface** : composants partagés de `apps/web/src/ui` (web) et `apps/mobile/src/ui.tsx` (mobile) ; pas de composant copié dans une page. Thème clair, couleurs KiT Hub (violet `#5a3fd1` en accent, cyan rare, beaucoup de blanc).
- **Textes visibles en français**, clairs, sans jargon technique. Un message d’erreur dit quoi faire.
- **Pas de reformatage** ni de renommage hors du ticket.

## 6. Tests

- `npm test` lance tous les tests (API, base, contrats, scripts, web) sur une base neuve en mémoire.
- `apps/api/src/contract.test.ts` vérifie que **chaque** route du contrat est montée, refuse un visiteur non connecté (401) et refuse un simple membre quand elle est réservée (403).
- `apps/api/src/testing.ts` fournit `startTestApi()` : une API complète sur une base neuve, avec `api.login('daniel')` (ou `'rh'`, `'admin'`…) qui renvoie le cookie, et `api.call('POST', '/justifications', { cookie, body })`. Inspirez-vous des fichiers `*.test.ts` du même module.
- L’app mobile : `cd apps/mobile && npx tsc --noEmit && npm test`. Tout ce qui touche à la caméra, aux notifications ou au natif se vérifie en plus sur un vrai téléphone avec la version de développement (voir [MOBILE.md](MOBILE.md)).

## Check-list avant d’ouvrir une Pull Request

- [ ] Branche créée depuis `develop` à jour, un seul ticket
- [ ] `npm run check` passe
- [ ] `npm run owner:check -- VotrePrenom` passe
- [ ] Nouvelle route ? Ajoutée à `routes.ts`, droits vérifiés, `docs/API.md` régénéré
- [ ] Nouvelle table ou colonne ? Migration neuve, validée par Daniel
- [ ] Changement visible ? Capture d’écran dans la PR, testé à 360 px de large
- [ ] Changement mobile ? Testé sur téléphone ; natif ou non (voir MOBILE.md)
- [ ] Aucun secret, aucune donnée réelle, pas de `.env` ni de clé dans le commit
- [ ] Documentation mise à jour si le comportement change

## 7. Mise en production

Réservée au responsable de la mise en production (aujourd’hui Francis). L’ordre ne change jamais : **serveur d’abord, app ensuite**. Détails dans [DEPLOIEMENT.md](DEPLOIEMENT.md).
