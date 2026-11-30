# KIT-Pulse mobile

Depuis la racine du dépôt, installer les dépendances avec `npm ci`, puis lancer :

```sh
cd apps/mobile
npx expo start --lan
```

Ouvrir le QR code dans une version d’Expo Go compatible avec le SDK 58. Le téléphone et l’ordinateur doivent partager le réseau. L’API utilisée par défaut est `https://pulse.kit-hub.com` ; ne réaliser un pointage réel qu’avec l’accord de la personne concernée.

Pour une API de développement, copier `.env.example` vers `.env.local` et remplacer l’adresse par celle accessible depuis le téléphone, par exemple l’adresse LAN de l’ordinateur. `127.0.0.1` sur le téléphone désigne le téléphone lui-même. Redémarrer Expo après modification. L’aperçu web local utilise actuellement un `.env.local` particulier : le supprimer ou le modifier avant le test sur téléphone.

Vérifications locales : `npm run typecheck`, `npm test` et `npx expo export --platform android` depuis ce dossier. Le verrou npm est celui de la racine.

La session utilise le cookie HTTP-only de l’API. Sa persistance dans Expo Go, les permissions caméra et GPS, ainsi que le pointage et la signature sur un appareil réel restent à vérifier sur téléphone. La clé privée de l’appareil est conservée dans SecureStore et la signature est produite par logiciel. Les photos de pointage sont traitées par le serveur ; les fichiers temporaires de capture sont supprimés après traitement.
