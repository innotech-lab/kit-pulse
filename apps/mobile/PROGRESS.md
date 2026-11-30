# Progression mobile

- Fait : socle Expo SDK 58 et Expo Router ; connexion et changement de mot de passe ; écrans pointage, tâches, agenda, congés, récapitulatif, notifications et vues RH simples ; typecheck et export Android réussis.
- Fait : signature ECDSA P-256 vérifiée contre Node ; modèles de lettres repris du web.
- Fait : corrections visuelles demandées, verrouillage npm unique, aperçu web de connexion et de pointage vérifié sur une base locale isolée.
- Fait : clé conservée dans SecureStore, suppression des fichiers temporaires de capture, typecheck et nouvel export Android réussis.
- À vérifier sur téléphone : cookie httpOnly, permissions caméra/GPS, signature native et parcours de pointage complet.
- Hors périmètre mobile : mise à jour nécessaire de package-lock.json racine (nouveau workspace) ; aucune modification API.
- Aperçu web : http://127.0.0.1:8082, API et base temporaires. Le fichier ignoré apps/mobile/.env.local pointe vers cet aperçu ; le retirer avant le test Expo Go sur téléphone pour utiliser l'API configurée.

Connexion, pointage, Agenda, Tâches, Congés et Plus validés par Claude. Captures RH réalisées en 1440 px avec une arrivée sans photo, une demande de congé et une justification dans la base d'aperçu isolée ; aucune décision n'a été envoyée. Le parcours natif reste à vérifier avec Francis.

Revue RH : groupes et compteurs dans Plus, feuille de consultation d'arrivée, segmenté de congés et compteur des demandes en attente ajoutés. Vérifiés sur la base d'aperçu, sans validation ni refus ; attente des retours du téléphone.
