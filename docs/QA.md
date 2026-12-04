# Qualité : tests et recette

## Tests automatiques

`npm run check` doit passer avant toute Pull Request : vérification des types (API, contrats, web), tests, compilation du site, empreinte de la base.

| Ce qui est testé | Où |
|---|---|
| Chaque route est montée, refuse un visiteur (401) et un rôle non autorisé (403) | `apps/api/src/contract.test.ts` |
| Écritures sans en-tête `X-KitPulse` refusées | `apps/api/src/contract.test.ts` |
| Règles métier de chaque module (pointage, retards, justifications, congés, tâches, agenda, visage, notifications…) | `apps/api/src/modules/*/*.test.ts` |
| Reconnaissance du visage | `apps/api/src/face/engine.test.ts` |
| Configuration (options interdites en production) | `apps/api/src/core/config.test.ts` |
| Migrations et empreinte de la base | `db/lib.test.ts`, `npm run db:verify` |
| Zones de responsabilité | `scripts/check-ownership.test.mjs` |
| La doc d’API correspond au code | `scripts/api-doc.test.mjs` |
| App mobile | `cd apps/mobile && npx tsc --noEmit && npm test` |

Règle : une règle métier nouvelle a son test ; un bug corrigé a le test qui l’aurait détecté.

## Recette manuelle avant une mise en production

À faire sur l’environnement de démonstration (jamais sur la production), sur le web **et** sur l’app Android quand la fonctionnalité existe des deux côtés.

| Scénario | Attendu |
|---|---|
| Connexion avec un mot de passe temporaire | Changement de mot de passe obligatoire avant toute autre page |
| Arrivée au KiT Hub, appareil de la personne, visage enregistré | Arrivée envoyée, verdicts « reconnu », « dans le KiT Hub », à valider par les RH |
| Arrivée, départ ou retour hors du KiT Hub, sans position, ou position à ± plus de 150 m | Refusé avec un message clair (départ : « demandez aux RH ») ; rien n’est enregistré ; refus au journal d’audit |
| Arrivée sur l’appareil d’un collègue | Acceptée mais signalée aux RH (appareil nommé), le collègue est notifié |
| Deux clics rapides sur « Pointer » | Un seul pointage |
| Arrivée après 08:10 (horaire 08:00, tolérance 10 min) | Carte « Arrivé avec … de retard » et bouton « Justifier » qui ouvre la justification pré-remplie |
| Pas d’arrivée à 08:25 | Carte « Vous êtes en retard de 25 min » qui avance en direct |
| Jour férié, week-end, congé accordé | Aucune carte de retard, journée correctement qualifiée |
| Départ oublié | Après 21:00, la personne n’apparaît plus présente |
| Justification envoyée puis refusée avec motif | Notification à la personne, motif visible |
| Enregistrement du visage par la personne | Lettre → tutoriel → scan automatique → « en attente » ; RH valident ; photos supprimées après décision |
| Tête inclinée ou de profil pendant le scan | Consigne affichée, pas de photo prise |
| Retrait du consentement | Empreinte supprimée, statut « non enregistré » |
| Notification avec l’app fermée (téléphone) | Bannière Android ; la toucher ouvre la bonne page |
| Mise à jour publiée | Fenêtre « Nouvelle mise à jour » au centre ; l’app redémarre sur la nouvelle version (date visible dans « Mon compte ») |
| Un MEMBER appelle une route réservée | 403 |
| Compte désactivé avec une session ouverte | 401 à la requête suivante |
| Texte `<script>` dans une tâche ou un motif | Affiché comme du texte |
| Écran de 360 px de large, clavier seul | Tout reste utilisable |

## Gravité d’un bug

**Bloquant** : pointage faux ou perdu, fuite de données, perte de données, page blanche, impossible de se connecter. Il se corrige avant toute autre chose et peut justifier une mise en production le jour même.
