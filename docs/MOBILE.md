# App mobile (Android)

L’app KIT-Pulse est une app **Expo SDK 58** (React Native 0.88, expo-router, Reanimated 4), dans `apps/mobile`. Elle utilise la même API que le site et les mêmes contrats (`@kit-pulse/contracts`). Elle est distribuée en **APK**, sans Play Store, et se met à jour toute seule.

## Structure

| Fichier | Rôle |
|---|---|
| `app/index.tsx` | Point d’entrée : session, liste des pages par rôle, barre d’onglets, en-tête (profil, cloche), navigation par lien de notification |
| `src/ui.tsx` | Système de design : thème, `Button` (animations de validation), `Card`, `Sheet`, `Input`, `Pill`, `Screen`… |
| `src/api.ts` | Appels à l’API (cookie de session, en-tête `X-KitPulse`) ; adresse lue dans `EXPO_PUBLIC_API_URL` |
| `src/Punch.tsx`, `ArrivalCamera.tsx` | Pointage, carte de retard, arrivée avec scan du visage |
| `src/FaceScanner.tsx`, `FaceGuide.tsx`, `FaceEnroll.tsx`, `MyFace.tsx` | Visage : scanner avec détection, tutoriel en points, enregistrement, page « Mon visage » et validation RH |
| `src/Permissions.tsx` | Écran de première ouverture (caméra, localisation, notifications) |
| `src/push.ts` | Notifications push : jeton, ouverture de la bonne page au toucher |
| `src/UpdateBanner.tsx` | Fenêtre « Nouvelle mise à jour » et version affichée dans « Mon compte » |
| `src/TabBar.tsx`, `NotificationsPanel.tsx` | Barre d’onglets animée, panneau des notifications |
| autres `src/*.tsx` | Une page par fichier : Tâches, Agenda, Congés, Présences, Équipe, Justifications, Tableau de bord, Administration |
| `app.json`, `app.config.js`, `eas.json` | Configuration native et profils de compilation |
| `.eas/workflows/production.yml` | Publication automatique (voir plus bas) |

## Deux sortes de changements : JavaScript ou natif

C’est la notion la plus importante pour travailler sur l’app.

- **Changement JavaScript** (écrans, textes, logique, styles, appels API) : il part en **mise à jour** (EAS Update). Les téléphones affichent la fenêtre « Nouvelle mise à jour », l’app redémarre, c’est fini. Aucun APK à réinstaller.
- **Changement natif** : ajout ou mise à jour d’une bibliothèque qui contient du code natif, plugin ou autorisation dans `app.json`, icône, écran de démarrage, montée de version d’Expo. Il faut **un nouvel APK**, que chacun réinstalle.

L’app identifie sa partie native par une **empreinte** (`runtimeVersion: { policy: "fingerprint" }`). Une mise à jour n’est livrée qu’aux APK qui ont exactement la même empreinte. Pour savoir si votre changement est natif :

```sh
cd apps/mobile
npx expo-updates fingerprint:generate --platform android   # comparer le hash avant / après votre changement
```

Un changement natif se discute avant : il impose une réinstallation à toute l’équipe.

**Piège** : l’empreinte compte aussi certains fichiers qui n’ont rien de natif (un `.gitignore` ajouté dans `apps/mobile` a suffi à la changer, et les mises à jour n’étaient plus livrées aux APK installés). Ces fichiers sont listés dans `apps/mobile/.fingerprintignore`. Après un push sur `mobile`, vérifiez toujours dans le workflow que l’étape « Mise à jour des téléphones » a tourné, et non « Nouvel APK de production ».

## Lancer l’app en développement

### Version de développement (recommandée)

La version de développement est un APK spécial qui charge le code depuis votre PC, avec rechargement instantané, **et** contient tous les modules natifs (détection du visage, notifications). Demandez le lien du dernier build `development` (expo.dev → projet kit-pulse-mobile → Builds), installez-le sur un téléphone Android, puis :

```sh
cd apps/mobile
REACT_NATIVE_PACKAGER_HOSTNAME=<IP du PC> EXPO_PUBLIC_API_URL=http://<IP du PC>:4100 npx expo start --dev-client --lan --port 8090
```

- Le téléphone et le PC doivent être sur le **même Wi-Fi**. `127.0.0.1` sur le téléphone désigne le téléphone lui-même : utilisez l’IP du PC.
- Lancez une API joignable depuis le téléphone (`API_HOST=0.0.0.0`, de préférence sur une base de démo, voir [DEVELOPPEMENT.md](DEVELOPPEMENT.md#une-base-de-démonstration-séparée)).
- Le premier chargement prend une trentaine de secondes. Si l’app reste sur « Reloading… », fermez-la complètement et rouvrez-la.
- Secouer le téléphone ouvre le menu de développement (Reload, inspecteur).
- **Ne pointez jamais sur la production depuis une version de développement** : un pointage envoyé à pulse.kit-hub.com est réel.

Si votre changement ajoute un module natif, la version de développement doit elle-même être recompilée (`eas build --profile development`).

### Expo Go (limité)

`npx expo start --go --lan` fonctionne pour les écrans simples, mais Expo Go ne contient ni la détection du visage (le scan passe alors en prise manuelle), ni les notifications push. À réserver aux retouches d’interface.

## Profils de compilation (`eas.json`)

| Profil | Usage | API | Canal de mises à jour |
|---|---|---|---|
| `development` | Version de développement (dev client) | celle de votre `.env.local` / commande | `development` |
| `preview` | Version finale de test | pulse.kit-hub.com | `preview` |
| `preview-demo` | Version finale branchée sur une API de démo en HTTP local, pour tester les mises à jour sans toucher la production | `http://<IP>:4100` | `preview-demo` |
| `production` | **L’APK de l’équipe** | pulse.kit-hub.com | `production` |

Le HTTP non chiffré n’est autorisé que pour `preview-demo` (`app.config.js`). Toutes les autres versions n’acceptent que le HTTPS.

```sh
cd apps/mobile
npx eas-cli build -p android --profile <profil>        # compile sur les serveurs d’Expo (file d’attente possible)
npx eas-cli update --channel <canal> --environment preview --platform android --message "…"   # publie une mise à jour
```

## Publication automatique

Le flux de l’équipe est décrit dans [CONTRIBUER.md](CONTRIBUER.md#1-les-branches) : `develop` → `main` (serveur) → `mobile` (app).

Le dépôt GitHub est relié au projet Expo (dossier de base `apps/mobile`). Un **push sur la branche `mobile`** qui touche `apps/mobile/**` ou `packages/contracts/**` lance `.eas/workflows/production.yml` :

1. calcul de l’empreinte native ;
2. recherche d’un APK de production déjà compilé avec cette empreinte ;
3. s’il existe : **mise à jour** publiée sur le canal `production` ; sinon : **nouvel APK** de production.

Une modification de documentation seule ne déclenche rien. Un push sur `develop` ou `main` ne déclenche jamais ce workflow.

Avant de modifier le workflow : `npx -y eas-cli@latest workflow:validate .eas/workflows/production.yml --non-interactive`.

### Compiler l’APK sur GitHub (sans file d’attente)

Si la file d’Expo est trop longue, `.github/workflows/android-apk.yml` compile le même APK de production sur GitHub Actions (lancement manuel : Actions → « APK Android » → Run workflow, ou `gh workflow run android-apk.yml --ref main`). Il est signé avec la **même clé qu’Expo**, grâce à quatre secrets du dépôt (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), si bien qu’un APK d’Expo peut ensuite le remplacer sans désinstaller. L’APK est dans les artefacts de l’exécution (`kit-pulse-apk`).

## Notifications push

- Le téléphone obtient un jeton Expo après l’autorisation et l’envoie au serveur (`POST /notifications/push-token`) ; il le retire à la déconnexion.
- Le serveur envoie par Expo Push, qui transmet à Firebase Cloud Messaging. La clé du compte de service Firebase (FCM V1) est **déposée chez Expo** (`eas credentials`) et n’est jamais dans le dépôt. `google-services.json` (configuration publique Firebase de l’app) est dans `apps/mobile`.
- En développement, l’API n’envoie de push qu’avec `PUSH_ENABLED=true`.
- Toucher une notification ouvre la page de son `link`, y compris quand l’app était fermée.

## Le scan du visage sur Android

- Détection en direct sur le téléphone : `react-native-vision-camera` + `react-native-vision-camera-face-detector` (ML Kit). Rotation (yaw), inclinaison (roll), nombre de visages ; la photo part toute seule quand la position est tenue un court instant. La reconnaissance elle-même se fait sur le serveur.
- Sans module natif (Expo Go), `FaceScanner` passe automatiquement en prise manuelle.
- Pièges connus, déjà corrigés, à ne pas réintroduire :
  - ne pas utiliser `useFaceDetectorOutput` de la bibliothèque : il recrée la sortie à chaque rendu, ce qui reconfigure la caméra en boucle (« Camera is closed »). Créer la sortie une fois avec `createFaceDetectorOutput` dans un `useMemo` ;
  - passer `device="front"` à la caméra, pas l’objet appareil (il change à chaque ouverture et relance la configuration) ;
  - verrouiller la prise (`useRef`) : la détection reçoit plusieurs images avant que l’état React ne change ;
  - l’aperçu est retourné en miroir pour l’affichage seulement ; les photos envoyées au serveur ne le sont pas.

## Ajouter un écran

1. Créer `src/MaPage.tsx` avec les composants de `src/ui.tsx` (`Screen`, `Card`, `Button`…).
2. Dans `app/index.tsx` : ajouter la clé au type `Page`, l’ajouter à la liste des pages du ou des rôles concernés, à la table des libellés et icônes, et au `switch` qui affiche le contenu.
3. Si une notification doit y mener : gérer son ancre dans la fonction `navigate(link)`.
4. Vérifier : `npx tsc --noEmit`, puis sur un téléphone avec la version de développement.

## Vérifications

```sh
cd apps/mobile
npx tsc --noEmit
npm test
npx expo config --type public     # la configuration finale (icône, autorisations, canal…)
```

## Problèmes fréquents

| Symptôme | Cause et solution |
|---|---|
| `unable to verify the first certificate` avec `eas` ou `npm` | Réseau qui inspecte le HTTPS : préfixer par `NODE_OPTIONS=--use-system-ca` |
| La fenêtre de mise à jour n’apparaît pas | Version de développement (désactivé en `__DEV__`), ou empreinte native différente de la mise à jour publiée, ou mauvais canal |
| Pas de notification app fermée | Clé FCM absente chez Expo, ou `PUSH_ENABLED` non activé sur l’API de démo, ou autorisation refusée sur le téléphone |
| L’app installée ne joint pas l’API de démo | HTTP refusé hors profil `preview-demo`, ou téléphone sur un autre réseau |
| Installer un APK « remplace » mal | APK signés avec des clés différentes : désinstaller d’abord |
