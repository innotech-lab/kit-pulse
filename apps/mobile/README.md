# KIT-Pulse mobile

Depuis la racine du dépôt, installer les dépendances avec `npm ci`, puis lancer :

```sh
cd apps/mobile
npx expo start --lan
```

Ouvrir le QR code avec une version d’Expo Go compatible avec le SDK 58. En mode LAN, le téléphone et l’ordinateur doivent partager le réseau ; pour un essai à distance, utiliser un tunnel Expo fonctionnel et ouvrir son QR code dans Expo Go. Le tunnel transporte le paquet de l’application : l’URL de l’API est configurée séparément.

L’API utilisée par défaut est `https://pulse.kit-hub.com`. Cette adresse désigne la production : un pointage envoyé est réel. Ne réaliser un pointage réel qu’avec l’accord de la personne concernée.

Pour une API de développement, copier `.env.example` vers `.env.local` et remplacer l’adresse par celle accessible depuis le téléphone, par exemple l’adresse LAN de l’ordinateur. `127.0.0.1` sur le téléphone désigne le téléphone lui-même. Expo intègre `EXPO_PUBLIC_API_URL` au paquet : après modification, redémarrer le serveur Expo et recharger l’application sur l’appareil. L’aperçu web local utilise actuellement un `.env.local` particulier qui pointe vers `http://127.0.0.1:8082` : le supprimer ou le remplacer avant de lancer un nouveau serveur Expo Go, et vérifier la configuration du processus utilisé pour le test à distance. Ne pas modifier un tunnel déjà utilisé par un autre testeur.

Vérifications locales : `npm run typecheck`, `npm test` et `npx expo export --platform android` depuis ce dossier. Le verrou npm est celui de la racine.

La session utilise le cookie HTTP-only de l’API. Sur le téléphone de Francis, vérifier la connexion et sa persistance après relance, la déconnexion, les permissions caméra et GPS, la capture guidée, la signature de l’appareil, puis un pointage complet autorisé et son affichage côté RH. Vérifier aussi les écrans, le défilement et le geste d’actualisation sur l’appareil ; l’export Android et l’aperçu web ne prouvent pas leur fonctionnement natif.

La clé privée de l’appareil est conservée dans SecureStore et la signature est produite par logiciel. Les photos de pointage sont traitées par le serveur ; les fichiers temporaires de capture sont supprimés après traitement.
