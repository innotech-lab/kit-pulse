# Mise en production

Réservée au responsable de la mise en production (aujourd’hui Francis). L’accès SSH au serveur se demande à lui ; il n’est écrit nulle part dans le dépôt.

## L’ordre, toujours le même

```
develop (validé)  →  main  →  serveur (sauvegarde, code, build, redémarrage)  →  mobile  →  téléphones
```

**Le serveur passe toujours avant l’app.** Une app qui appelle une route que le serveur ne connaît pas encore affiche des erreurs à toute l’équipe. Une API plus récente que l’app ne pose pas de problème tant qu’on ne supprime rien dont l’app a besoin.

## L’environnement de production

| Élément | Valeur |
|---|---|
| Adresse | https://pulse.kit-hub.com |
| Serveur | Linux, Node 24, dépôt cloné dans `~/kit-pulse` sur la branche `main` |
| Service | `systemd`, unité `kit-pulse` (API + site compilé) |
| Proxy | nginx en HTTPS devant l’API (`TRUST_PROXY=loopback`) |
| Base | `data/kit-pulse.db` (SQLite), sauvegardes dans `backups/` |
| Configuration | `.env` du serveur : `NODE_ENV=production`, aucune option `DEV_*` (l’API refuse de démarrer sinon) |

## Déployer le serveur et le site

1. **Vérifier `develop`** : `npm run check` passe, la recette est faite.
2. **Avancer `main`** sur `develop` (avance rapide, sans commit de fusion) et pousser :
   ```sh
   git switch main && git merge --ff-only develop && git push origin main
   ```
3. **Sur le serveur** :
   ```sh
   cd ~/kit-pulse
   npm run db:backup                 # copie cohérente de la base, avant toute chose
   git pull --ff-only origin main
   npm ci                            # SEULEMENT si package.json ou package-lock.json ont changé
   npm run build                     # recompile le site
   sudo systemctl restart kit-pulse  # applique les migrations au démarrage
   systemctl status kit-pulse --no-pager | head -5
   ```
4. **Contrôler** : `https://pulse.kit-hub.com/api/health` répond `{"ok":true}`, la connexion fonctionne, la nouvelle fonctionnalité est visible.

Une migration est appliquée automatiquement au redémarrage. Si elle est délicate, la tester avant sur une copie de la base de production (`DATABASE_FILE=/tmp/copie.db node db/migrate.ts`).

## Publier l’app

Une fois le serveur à jour :

```sh
git switch mobile && git merge --ff-only develop && git push origin mobile
```

Le workflow Expo publie une mise à jour, ou compile un nouvel APK si la partie native a changé (voir [MOBILE.md](MOBILE.md#publication-automatique)). Suivi sur expo.dev → kit-pulse-mobile → Workflows.

- **Mise à jour** : rien à faire, les téléphones affichent « Nouvelle mise à jour ».
- **Nouvel APK** : partager le lien de l’APK à l’équipe ; chacun l’installe par-dessus l’ancienne version (même clé de signature, la connexion est conservée).

## Revenir en arrière

- **Serveur** : `git reset --hard <commit précédent>` sur le serveur, `npm run build`, redémarrer. Une migration déjà appliquée n’est pas annulée par ce retour : si elle pose problème, arrêter le service et restaurer la dernière sauvegarde de `backups/`.
- **App (mise à jour)** : republier la mise à jour précédente depuis expo.dev (Updates → republish), ou corriger et repousser sur `mobile`.

## Première installation d’un serveur

1. Node 24, Git, nginx avec un certificat HTTPS.
2. `git clone` du dépôt, `git switch main`, `npm ci`, `npm run build`.
3. `.env` de production à partir de `.env.example` : `NODE_ENV=production`, `TRUST_PROXY=loopback`, `API_HOST=127.0.0.1`, options `DEV_*` à `false`.
4. `npm run db:migrate` (le seed de démonstration est interdit en production), puis `npm run admin:create` (voir [BASE-DE-DONNEES.md](BASE-DE-DONNEES.md#premier-administrateur-nouvelle-installation)).
5. Service `systemd` qui lance `node apps/api/src/server.ts` dans le dossier du dépôt et redémarre en cas d’arrêt.
6. Sauvegarde quotidienne planifiée (`npm run db:backup`), avec un test de restauration de temps en temps.
7. Surveillance de `GET /api/health`.
