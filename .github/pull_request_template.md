## Ticket

<!-- Identifiant et lien du ticket, ex. LEAVE-004 -->

## Ce qui change

<!-- Pour qui, quoi, pourquoi. Capture d'écran pour tout changement visible (web à 360 px, app sur téléphone). -->

## Vérifications (voir docs/CONTRIBUER.md)

- [ ] Branche créée depuis `develop` à jour, un seul ticket
- [ ] `npm run check` passe
- [ ] `npm run owner:check -- MonPrenom` passe (aucun fichier hors de ma zone)
- [ ] Nouvelle route : déclarée dans `routes.ts`, droits vérifiés, `node scripts/api-doc.ts` relancé
- [ ] Nouvelle table ou colonne : nouvelle migration validée par Daniel
- [ ] Mobile : testé sur téléphone ; changement natif ? (oui / non)
- [ ] Aucun secret, aucune donnée réelle, pas de `.env` ni de clé
- [ ] Documentation mise à jour si le comportement change
- [ ] Une autre personne a relu
