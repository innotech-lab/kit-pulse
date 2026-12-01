# KIT-Pulse

<img src="docs/assets/kithub.png" alt="KiT Hub" width="220" />

Plateforme de présence de KiT Hub (Bujumbura) : pointage avec reconnaissance du visage, retards et justifications, congés, tâches, agenda, disponibilité de l’équipe et notifications. Un site web et une app Android, sur une seule API.

- **Production** : https://pulse.kit-hub.com
- **App Android** : APK distribué directement (pas de Play Store), mis à jour automatiquement.
- **Dépôt** : monorepo npm (`apps/api`, `apps/web`, `apps/mobile`, `packages/contracts`, `db`).

## Démarrer en 5 minutes

Prérequis : Node 24 LTS (22.18 minimum) et Git.

```sh
git clone https://github.com/innotech-lab/kit-pulse.git && cd kit-pulse
git switch develop
npm ci
npm run setup     # crée .env, construit la base locale, vérifie son empreinte
npm run dev:api   # terminal 1 → http://127.0.0.1:4000
npm run dev:web   # terminal 2 → http://127.0.0.1:5173
```

Comptes de développement : `admin@kitpulse.local`, `rh@kitpulse.local`, `coordination@kitpulse.local`, `daniel@kitpulse.local` (et les autres prénoms de l’équipe). Le mot de passe commun est la constante `SEED_PASSWORD` de `db/seed/10_users.ts`. Ces comptes n’existent qu’en local.

Derrière un réseau qui inspecte le HTTPS (erreur `UNABLE_TO_VERIFY_LEAF_SIGNATURE` ou `unable to verify the first certificate`) : lancer les commandes avec `NODE_OPTIONS=--use-system-ca`. Ne jamais désactiver la vérification TLS.

## Documentation

| Document | Pour quoi |
|---|---|
| [docs/CONTRIBUER.md](docs/CONTRIBUER.md) | **À lire en premier.** Branches, tickets, commits, Pull Requests, relecture, zones de responsabilité |
| [docs/DEVELOPPEMENT.md](docs/DEVELOPPEMENT.md) | Poste de travail, variables d’environnement, base de démo, tests, astuces |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Comment le système est construit et pourquoi |
| [docs/API.md](docs/API.md) | Référence de toutes les routes (générée depuis le code) |
| [docs/BASE-DE-DONNEES.md](docs/BASE-DE-DONNEES.md) | Tables, migrations, empreinte, sauvegardes |
| [docs/MOBILE.md](docs/MOBILE.md) | App Android : Expo, builds, mises à jour, notifications push, publication |
| [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md) | Mise en production du serveur et de l’app, dans le bon ordre |
| [docs/SECURITE.md](docs/SECURITE.md) | Secrets, données personnelles, visage et consentement |
| [docs/QA.md](docs/QA.md) | Tests automatiques et recette manuelle |
| [docs/GUIDE-UTILISATEUR.md](docs/GUIDE-UTILISATEUR.md) | Mode d’emploi pour l’équipe, par rôle |

Les documents de lancement du projet (planning, cahiers des charges individuels, plan V2) sont conservés dans [docs/historique/](docs/historique/). Ils décrivent l’état de novembre 2026 et ne font plus référence.

## Commandes utiles

| Commande | Rôle |
|---|---|
| `npm run check` | Tout vérifier avant une PR : types, tests, build du web, empreinte de la base |
| `npm test` | Tests seuls (base en mémoire, rien n’est abîmé) |
| `npm run db:reset` | Reconstruit la base locale à l’identique pour tout le monde |
| `npm run db:verify` | Vérifie que la base locale correspond à l’empreinte de l’équipe |
| `npm run owner:check -- Prenom` | Vérifie que la branche ne touche que les fichiers dont on a la charge |
| `node scripts/api-doc.ts` | Régénère `docs/API.md` après un changement de routes |
