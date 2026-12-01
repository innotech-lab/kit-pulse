# Sécurité et données personnelles

KIT-Pulse traite des données sensibles : présences, position au moment du pointage, photos, empreintes de visage. Ces règles s’appliquent à tous les contributeurs.

## Les secrets

| Secret | Où il vit | Jamais |
|---|---|---|
| `.env` de production | Sur le serveur uniquement | Dans le dépôt, dans un message, dans une capture |
| Accès SSH au serveur | Postes des personnes habilitées | Dans le dépôt ou la documentation |
| Clé de signature Android (keystore) | Chez Expo (EAS) et dans les secrets GitHub du dépôt | En fichier dans le dépôt (`*.jks`, `credentials.json` sont ignorés par Git) |
| Clé du compte de service Firebase (FCM V1) | Chez Expo | Dans le dépôt ou un message |
| Mots de passe des comptes | Hachés dans la base | En clair où que ce soit |

Si un secret a fuité (commit, capture, message), prévenez immédiatement le responsable : il faut le **changer**, le supprimer de l’historique ne suffit pas.

`google-services.json` contient la configuration publique de l’app Firebase : il peut rester dans le dépôt.

## Ce que le code garantit

- **Droits côté serveur** : chaque route déclare ses rôles dans `packages/contracts/src/routes.ts` ; `createModule` les applique et un test vérifie toutes les routes. Masquer un bouton dans l’interface n’est jamais une protection.
- **Sessions** : cookie `httpOnly` et `SameSite=Strict`, durée limitée (`SESSION_TTL_HOURS`), coupées à la désactivation du compte. Premier accès avec un mot de passe temporaire : changement obligatoire (10 caractères minimum) avant toute autre action.
- **CSRF** : toute écriture exige l’en-tête `X-KitPulse: 1`.
- **Rejeu impossible** : un pointage répond à un défi à usage unique, signé par la clé de l’appareil.
- **Injections** : SQL toujours paramétré ; les textes saisis sont affichés comme du texte (jamais interprétés en HTML).
- **Traçabilité** : les décisions et corrections sensibles sont inscrites dans le journal d’audit.
- **Options de développement** interdites en production : l’API refuse de démarrer si `DEV_AUTO_APPROVE_DEVICES=true` avec `NODE_ENV=production`.

## Le visage : consentement et minimisation

- L’enregistrement du visage repose sur le **consentement** : la personne lit la lettre (`packages/contracts/src/faceConsent.ts`, versionnée) et l’accepte ; la version acceptée et la date sont enregistrées. Pour un enregistrement fait par l’administration, l’accord écrit de la personne est exigé.
- **Aucune photo d’enregistrement n’est gardée** : seule l’empreinte (128 nombres) est conservée. Les photos d’une demande faite depuis l’app sont supprimées dès la décision des RH.
- **Retrait** à tout moment depuis « Mon visage » : l’empreinte est supprimée immédiatement ; elle l’est aussi à la désactivation du compte.
- La reconnaissance **ne décide jamais seule** : les RH valident chaque arrivée.
- Toute modification de la lettre crée une **nouvelle version** (`FACE_CONSENT_VERSION`) ; ne jamais réécrire une version déjà acceptée.

## Les autres données personnelles

- **Photos d’arrivée** : supprimées 7 jours après le pointage.
- **Position** : demandée seulement au moment du pointage, jamais suivie en continu ; seuls le verdict (dans ou hors du KiT Hub), la distance et la précision sont utiles aux RH.
- **Appareils** : identifiés par une clé propre à l’appareil, pas par des informations personnelles.
- **Développement et tests** : uniquement des données fictives (`@kitpulse.local`). Ne jamais copier la base de production sur un poste ; ne jamais faire de démonstration ni de capture d’écran avec des données réelles.
- **App mobile de développement** : ne jamais la brancher sur la production pour tester ; un pointage envoyé à pulse.kit-hub.com est réel.

## Signaler une faille

Prévenez directement le responsable du projet, sans ouvrir de ticket public ni partager les détails dans un groupe. Décrivez ce que vous avez observé et comment le reproduire.
