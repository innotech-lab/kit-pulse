# Référence de l’API

> Fichier généré par `node scripts/api-doc.ts` depuis `packages/contracts/src/routes.ts`. Ne pas le modifier à la main :
> modifiez la table des routes puis relancez le script. `npm test` échoue si ce fichier n’est plus à jour.

## Conventions

- Toutes les routes sont préfixées par `/api/<module>`.
- Authentification : cookie de session `httpOnly` posé par `POST /api/auth/login`. L’app mobile utilise le même cookie.
- Toute écriture (POST, PUT, PATCH, DELETE) exige l’en-tête `X-KitPulse: 1` (protection CSRF).
- Réponse d’erreur : `{ "error": { "code", "message", "details", "ref" } }` ; `ref` (aussi dans l’en-tête `X-Request-Ref`) est affichée dans la fenêtre d’erreur et retrouvée dans la table `error_log` (`GET /api/errors?ref=…`). Codes HTTP : 400 données invalides, 401 non connecté, 403 droits insuffisants ou mot de passe à changer (`MUST_CHANGE_PASSWORD`), 404, 409 conflit.
- Périodes : `?from=AAAA-MM-JJ&to=AAAA-MM-JJ`. Dates-heures en UTC (`…Z`) ; `workDate` est le jour local (Africa/Bujumbura).
- Les corps de requête et de réponse sont décrits par les schémas Zod de `packages/contracts/src/` (`schemas.ts`, `v2.ts`, `leaves.ts`, `activity.ts`, `faceConsent.ts`).
- Santé du service : `GET /api/health` → `{ "ok": true }` (sans compte).

## Routes (88)

### auth

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| POST | `/api/auth/login` | Sans compte | AUTH-001 | Connexion |
| POST | `/api/auth/logout` | Tout compte | AUTH-001 | Deconnexion |
| GET | `/api/auth/me` | Tout compte | AUTH-001 | Compte connecte |
| POST | `/api/auth/change-password` | Tout compte | AUTH-002 | Changer son mot de passe |

### users

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| GET | `/api/users/directory` | Tout compte | USER-001 | Annuaire minimal des comptes actifs |
| GET | `/api/users/email-domain` | Tout compte | USER-006 | Lire le domaine email |
| PUT | `/api/users/email-domain` | ADMIN | USER-006 | Modifier le domaine email |
| GET | `/api/users` | ADMIN, HR | USER-001 | Lister les comptes |
| POST | `/api/users` | ADMIN | USER-002 | Creer un compte et son ID KIT-HUB |
| PATCH | `/api/users/:id` | ADMIN | USER-003 | Modifier un compte ou son ID KIT-HUB |
| POST | `/api/users/:id/deactivate` | ADMIN | USER-004 | Desactiver et couper les sessions |
| POST | `/api/users/:id/activate` | ADMIN | USER-004 | Reactiver |
| POST | `/api/users/:id/reset-password` | ADMIN | USER-005 | Reinitialiser le mot de passe |
| GET | `/api/users/me/face` | Tout compte | FACE-01 | Mon visage : enregistre ou non, derniere demande |
| POST | `/api/users/me/face` | Tout compte | FACE-01 | Enregistrer mon visage (lettre de consentement acceptee) : en attente de validation |
| DELETE | `/api/users/me/face` | Tout compte | FACE-01 | Retirer mon consentement : empreinte supprimee |
| GET | `/api/users/face/requests` | ADMIN, HR | FACE-02 | Visages a valider |
| GET | `/api/users/face/requests/:rid/photos/:n` | ADMIN, HR | FACE-02 | Photo d une demande a valider |
| POST | `/api/users/face/requests/:rid` | ADMIN, HR | FACE-02 | Valider ou refuser un visage |
| POST | `/api/users/face/invite` | ADMIN, HR | FACE-03 | Inviter les personnes sans visage a l enregistrer |
| GET | `/api/users/:id/face` | ADMIN, HR | V2-L4 | Etat de l enregistrement du visage |
| POST | `/api/users/:id/face` | ADMIN, HR | V2-L4 | Enregistrer le visage (consentement) |
| DELETE | `/api/users/:id/face` | ADMIN, HR | V2-L4 | Supprimer l empreinte faciale |

### audit

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| GET | `/api/audit` | ADMIN | AUDIT-001 | Journal des actions |

### reports

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| GET | `/api/reports/me` | Tout compte | REP-001 | Mon bilan |
| GET | `/api/reports/team` | ADMIN, HR, COORDINATOR | REP-001 | Bilan de toute une equipe |
| GET | `/api/reports/users/:id` | ADMIN, HR, COORDINATOR | REP-002 | Bilan individuel |
| GET | `/api/reports/activity` | Tout compte | REP-003 | Recap d activite (le sien, ou celui d une personne pour RH et admin) |

### presence

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| POST | `/api/presence/challenge` | Tout compte | PRES-001 | Demander un defi de pointage |
| GET | `/api/presence/me/today` | Tout compte | PRES-002 | Mes pointages du jour |
| GET | `/api/presence/today` | ADMIN, HR, COORDINATOR | PRES-003 | Qui est present maintenant |
| GET | `/api/presence` | ADMIN, HR | PRES-003 | Historique des pointages |
| POST | `/api/presence/manual` | ADMIN, HR | PRES-004 | Correction manuelle motivee et auditee |
| GET | `/api/presence/reviews` | ADMIN, HR | PRES-006 | Arrivees a valider (photo) |
| GET | `/api/presence/reviews/:id/photo` | ADMIN, HR | PRES-006 | Photo d une arrivee |
| POST | `/api/presence/reviews/:id` | ADMIN, HR | PRES-006 | Valider ou refuser une arrivee |
| POST | `/api/presence/web-punch` | Tout compte | V2-L2 | Pointer depuis le navigateur (appareil, lieu, photo, visage) |
| POST | `/api/presence/face-check` | Tout compte | V2-L3 | Analyser son visage avant d envoyer (rien n est enregistre) |
| POST | `/api/presence/offline-punch` | Tout compte | PRES-007 | Envoyer un pointage fait hors ligne (app), signe par l appareil, valide par les RH |
| GET | `/api/presence/reviews/:id/signals` | ADMIN, HR | V2-L5 | Indices d une arrivee |

### devices

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| POST | `/api/devices/web/register` | Tout compte | V2-L1 | Enregistrer cet appareil (cle du navigateur) |
| GET | `/api/devices/web` | ADMIN | V2-L1 | Lister les appareils web |
| GET | `/api/devices/web/:id` | ADMIN | V2-L1 | Fiche appareil (qui l a utilise) |
| POST | `/api/devices/web/:id/approve` | ADMIN | V2-L1 | Approuver un appareil web |
| POST | `/api/devices/web/:id/revoke` | ADMIN | V2-L1 | Revoquer un appareil web |
| POST | `/api/devices/web/:id/passkey/options` | Tout compte | V2-L1 | Options WebAuthn pour lier une passkey |
| POST | `/api/devices/web/:id/passkey` | Tout compte | V2-L1 | Lier une passkey a l appareil |

### attendance

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| GET | `/api/attendance/site` | Tout compte | V2-L2 | Lieu du KiT Hub |
| PUT | `/api/attendance/site` | ADMIN | V2-L2 | Regler le lieu du KiT Hub |
| GET | `/api/attendance/me` | Tout compte | ATT-001 | Mes journees |
| GET | `/api/attendance` | ADMIN, HR | ATT-002 | Journees de toute une equipe |
| GET | `/api/attendance/schedule` | Sans compte | ATT-003 | Horaire de travail (public : affiche sur la page de connexion) |
| PUT | `/api/attendance/schedule` | ADMIN, HR | ATT-003 | Modifier les horaires |
| GET | `/api/attendance/holidays` | Tout compte | ATT-004 | Jours feries |
| POST | `/api/attendance/holidays` | ADMIN, HR | ATT-004 | Ajouter un jour ferie |
| GET | `/api/attendance/festive` | Sans compte | FETE-01 | Theme de fete du jour (couleurs, decor, message) |
| PUT | `/api/attendance/festive` | ADMIN | FETE-01 | Theme de fete : automatique, coupe ou force |

### notifications

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| GET | `/api/notifications` | Tout compte | V2-L6 | Mes notifications |
| DELETE | `/api/notifications/read` | Tout compte | V2-L6 | Effacer mes notifications lues |
| POST | `/api/notifications/:id/read` | Tout compte | V2-L6 | Marquer une notification comme lue |
| POST | `/api/notifications/read-all` | Tout compte | V2-L6 | Tout marquer comme lu |
| POST | `/api/notifications/push-token` | Tout compte | MOB-01 | Enregistrer le jeton push du telephone |
| DELETE | `/api/notifications/push-token` | Tout compte | MOB-01 | Retirer le jeton push du telephone (deconnexion) |

### errors

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| POST | `/api/errors/client` | Sans compte | ERR-01 | Signaler les echecs reseau vus par l appareil |
| GET | `/api/errors` | ADMIN | ERR-01 | Journal des erreurs (par reference) |

### justifications

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| POST | `/api/justifications` | Tout compte | JUS-001 | Justifier un retard ou une absence |
| GET | `/api/justifications/me` | Tout compte | JUS-001 | Mes justifications |
| GET | `/api/justifications` | ADMIN, HR | JUS-002 | Justifications a traiter |
| POST | `/api/justifications/:id/review` | ADMIN, HR | JUS-002 | Accepter ou refuser |

### leaves

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| POST | `/api/leaves` | Tout compte | LEAVE-001 | Demander un conge (lettre) |
| GET | `/api/leaves/me` | Tout compte | LEAVE-001 | Mes demandes de conge |
| POST | `/api/leaves/:id/withdraw` | Tout compte | LEAVE-001 | Retirer sa demande en attente |
| GET | `/api/leaves` | ADMIN, HR | LEAVE-002 | Toutes les demandes de conge |
| POST | `/api/leaves/:id/decision` | ADMIN, HR | LEAVE-002 | Accorder ou refuser un conge |
| POST | `/api/leaves/:id/cancel` | ADMIN, HR | LEAVE-002 | Annuler un conge accorde (retour anticipe) |

### tasks

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| GET | `/api/tasks/me` | Tout compte | TASK-001 | Mes taches |
| GET | `/api/tasks` | ADMIN, HR, COORDINATOR | TASK-002 | Taches de toute une equipe |
| POST | `/api/tasks` | Tout compte | TASK-003 | Creer (pour soi, ou attribuer si ADMIN/HR/COORDINATOR) |
| PATCH | `/api/tasks/:id` | Tout compte | TASK-003 | Modifier |
| POST | `/api/tasks/:id/progress` | Tout compte | TASK-004 | Declarer une progression |

### availability

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| GET | `/api/availability` | Tout compte | AVL-001 | Disponibilite de chaque personne |
| PUT | `/api/availability/me` | Tout compte | AVL-002 | Changer ma disponibilite |

### agenda

| Méthode | Route | Accès | Ticket | Description |
|---|---|---|---|---|
| GET | `/api/agenda/me` | Tout compte | AGD-001 | Mon agenda |
| GET | `/api/agenda` | ADMIN, HR, COORDINATOR | AGD-002 | Agendas de toute une equipe |
| GET | `/api/agenda/tasks` | Tout compte | AGD-004 | Taches affichees dans l agenda (les siennes, ou celles d une personne pour RH, admin, coordination) |
| POST | `/api/agenda` | Tout compte | AGD-003 | Creer un evenement |
| PATCH | `/api/agenda/:id` | Tout compte | AGD-003 | Modifier |
| DELETE | `/api/agenda/:id` | Tout compte | AGD-003 | Supprimer |
