# Architecture

## Vue d’ensemble

```
 Navigateur (site web)        Téléphone Android (app)
   React + Vite                 Expo / React Native
        \                         /
         \   HTTPS, cookie de    /
          \  session httpOnly   /
           v                   v
        nginx (pulse.kit-hub.com, HTTPS)
                    |
        API Node.js + Express (apps/api)  ──►  Expo Push (notifications des téléphones)
                    |
           SQLite (node:sqlite)  +  data/photos (photos temporaires)
```

Un seul serveur sert l’API **et** le site web compilé (`apps/web/dist`). L’app mobile appelle la même API avec le même système de session.

Le site peut aussi être installé comme PWA. Son service worker conserve seulement le HTML de l’interface, les fichiers publics hachés, les icônes et les modèles de détection ; les navigations consultent d’abord le réseau. Il ne met jamais en cache les requêtes `/api` : les données et les pointages nécessitent une connexion au serveur. Le cache est versionné ; augmenter sa version dans `apps/web/public/sw.js` lors d’un changement des modèles ou d’une autre ressource publique non hachée. La PWA ne reçoit pas de notifications push ; le push existant concerne l’app Android.

## Le dépôt

| Dossier | Contenu |
|---|---|
| `packages/contracts` | **Le contrat partagé** : table des routes et droits (`routes.ts`), schémas Zod des données, énumérations, texte de la lettre de consentement, calcul du retard (`lateness.ts`). Importé par l’API, le web et le mobile |
| `apps/api` | L’API : `core/` (configuration, sessions, droits, erreurs, audit, notifications), `modules/<nom>/` (une fonctionnalité par dossier), `face/` (reconnaissance du visage) |
| `apps/web` | Le site : `core/` (session, appel API, découverte des pages), `ui/` (composants partagés, styles), `features/<nom>/` (une page par dossier) |
| `apps/mobile` | L’app Android (Expo SDK 58, expo-router). Voir [MOBILE.md](MOBILE.md) |
| `db` | Migrations SQL, seed de démonstration, empreinte, sauvegarde, création du premier admin |
| `scripts` | Installation d’un poste, contrôle des zones de responsabilité, génération de la doc d’API |

## Choix techniques

| Brique | Choix | Pourquoi |
|---|---|---|
| Langage | TypeScript partout | Un seul langage, types partagés entre serveur et clients |
| API | Node 24 + Express + Zod | Node exécute le TypeScript directement : pas d’étape de build côté serveur |
| Base | SQLite intégré à Node | Rien à installer, base identique sur chaque poste, largement suffisant pour une équipe et un serveur |
| Web | React + Vite, CSS maison | Peu de dépendances, rapide |
| Mobile | Expo (React Native) | Une app Android maintenable par l’équipe web, mises à jour sans Play Store |
| Sessions | Cookie `httpOnly`, `SameSite=Strict` | Révocable immédiatement (désactivation d’un compte), illisible par le JavaScript |
| Visage | face-api (empreinte de 128 nombres) calculée sur le serveur | Aucune photo d’enregistrement conservée ; décision toujours validée par un humain |

PostgreSQL ne deviendra utile que si plusieurs serveurs ou plusieurs sites écrivent en même temps.

## Principes qui protègent le code

- **Découverte automatique.** `apps/api/src/modules/<nom>/index.ts` est monté sur `/api/<nom>` ; `apps/web/src/features/<nom>/index.tsx` apparaît dans le menu. Ajouter une fonctionnalité ne modifie aucun fichier central, ce qui évite les conflits.
- **Les droits viennent du contrat.** Chaque route est déclarée une fois dans `packages/contracts/src/routes.ts` avec les rôles autorisés. `createModule` refuse une route non déclarée et applique les droits avant d’appeler le code. Un test vérifie toutes les routes. Le web et le mobile masquent les menus selon le rôle, mais **la sécurité est toujours côté serveur**.
- **Protection CSRF** : toute écriture exige l’en-tête `X-KitPulse: 1`, qu’un site tiers ne peut pas envoyer.
- **Isolation des modules** : un module n’utilise un autre que par son `public.ts`.
- **Traçabilité** : les écritures sensibles (décisions RH, corrections, comptes) passent par `audit(...)`.
- **Calcul à la lecture** : retards, absences et journées sont calculés quand on les lit, à partir des pointages, de l’horaire, des jours fériés et des congés. Rien à recalculer la nuit, rien de désynchronisé.

## Rôles

| Rôle | Code | Peut en plus d’un membre |
|---|---|---|
| Équipe | `MEMBER` | Son pointage, ses présences, justifications, congés, tâches, agenda, statut, visage |
| Coordination | `COORDINATOR` | Tableau de bord, présences et tâches de l’équipe, attribuer des tâches |
| Ressources humaines | `HR` | Valider arrivées, justifications, congés, visages ; horaires et jours fériés ; corrections de pointage |
| Administration | `ADMIN` | Tout, plus les comptes, appareils, domaine e-mail et réglages |

## Le pointage d’une arrivée

Une arrivée rassemble plusieurs indices. **On ne pointe que depuis le KiT Hub** (arrivée, départ et retour) : le lieu est la seule condition bloquante. Les autres indices douteux (appareil d’un collègue, visage non reconnu) sont signalés, et **les RH valident chaque arrivée**.

1. **Défi** : le client demande un nonce à usage unique (`POST /presence/challenge`), ce qui empêche de rejouer une ancienne requête.
2. **Appareil** : le navigateur ou le téléphone signe le défi avec une clé propre à l’appareil, non extractible. Le serveur reconnaît l’appareil de la personne, celui d’un collègue (nommé) ou un appareil inconnu.
3. **Lieu** : position GPS et précision, comparées à celles du KiT Hub (rayon configurable par l’administration). Le pointage est **refusé** hors de la zone, sans position, ou si la précision dépasse 150 m (`refuseOutsideSite` dans `presence/webPunch.ts`) ; le refus est inscrit au journal d’audit. Seule exception : tant que l’administration n’a pas réglé la position du KiT Hub, rien n’est bloqué.
4. **Visage** : trois photos (de face, tête tournée, de face). Le serveur calcule l’empreinte, la compare à celle enregistrée (seuil `FACE_MATCH_DISTANCE`) et vérifie que la tête a bougé entre les images (contrôle du vivant, `FACE_LIVENESS_MIN_YAW`).
5. **Validation RH** : la photo et les verdicts apparaissent dans « Arrivées à valider ». La photo est supprimée au bout de 7 jours.

Le départ : appareil et lieu, sans photo, **sur place uniquement** (sinon on pourrait pointer son départ en rentrant chez soi et gagner des heures sup). Un départ oublié se corrige par les RH (correction manuelle motivée). Après 21:00, une journée sans départ est close (personne n’apparaît « présent »).

**À venir** : dans l’app Android, détecter en arrière-plan la sortie du KiT Hub (géorepérage) pour enregistrer l’heure réelle de départ quand le pointage a été oublié. Demande l’autorisation de localisation « toujours », une nouvelle version de la lettre de consentement et un nouvel APK ; impossible sur le web, la PWA et l’iPhone.

## Le visage

- **Enregistrement par la personne elle-même** : lettre de consentement versionnée (`packages/contracts/src/faceConsent.ts`), tutoriel animé, scan avec prise automatique (détection sur l’appareil : face-api dans le navigateur, ML Kit sur Android). Les photos vont dans une **demande** (`face_requests`) que les RH ou l’administration valident ; seule l’empreinte validée passe dans `face_templates`, la seule table utilisée pour reconnaître. Les photos de la demande sont supprimées après la décision.
- **Enregistrement par l’administration** : même scan, avec accord écrit de la personne.
- **Retrait du consentement** : l’empreinte est supprimée immédiatement. Elle l’est aussi à la désactivation du compte.

## Les notifications

`notify(...)` écrit une notification (cloche du web et du mobile, avec un lien vers la bonne page) et l’envoie en push aux téléphones de la personne via le service Expo Push, qui passe par Firebase Cloud Messaging. Le push n’est envoyé qu’en production ou avec `PUSH_ENABLED=true`. Un téléphone désinstallé est oublié automatiquement.

## Le retard

Le calcul est partagé (`packages/contracts/src/lateness.ts`) pour que le web et le mobile affichent la même chose : avant l’arrivée, « retard en cours » une fois l’heure de début et la tolérance passées ; après une arrivée tardive, le retard constaté (celui du serveur quand il est connu), justifié ou non. Rien les jours non travaillés, fériés, en congé, ni après 21:00.
