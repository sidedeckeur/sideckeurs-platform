# Sideckeurs V7.2.9 — Mise à jour cumulative
Base de production : V7.2.8, commit 13363cd802c92e3d389355b7659bc205298424f2.

## Fonctionnalités
- Navigation joueur simplifiée, accès direct au pairing et au duel de la table de diffusion.
- Points de vie à deux joueurs sur un téléphone, clavier numérique partagé et Duel Manager autonome ; présentation des victoires clarifiée. Les LP publics sont limités à la table diffusée.
- Limites de requêtes distinctes pour le polling, le catalogue et les ressources ; réponse 429 avec Retry-After et journalisation agrégée.
- Scène Feature Match : ouvertures caméra transparentes 16:9, positions conservées, terrain transparent ; régie Preview/Program/TAKE fixe.
- Aura : nouvelle appellation visible, anciennes clés de stockage conservées.
- Recherche instantanée FR/EN selon les traductions disponibles, rareté et prévisualisations.
- Inventaire en liste éditable et correspondances privées entre amis ; prêts et emprunts indépendants, sur catalogues ou saisie manuelle.
- Deux commandes Discord optionnelles (/carte, /liste), à configurer après la mise à jour HTTPS.
- Conditions et politique actualisées. Les acceptations valides V2026-12-09 restent valides sans réécriture des anciennes dates ; les nouvelles inscriptions utilisent V2026-12-19. Une information non bloquante s'affiche à l'accueil.

## Données
Aucune migration destructive. Les enregistrements existants, sessions, liens, clés,
tournois, résultats, bibliothèques et modèles personnels restent dans leur répertoire
habituel. Le catalogue français se synchronise en option avec STM_CARD_SYNC_FR=1.
L'activation Discord est volontaire et indépendante du déploiement.
Les scripts de restauration doivent rester alignés avec le commit et la version
réellement déployés ; ne pas restaurer une base pour effectuer un simple rollback
de code. Les sauvegardes antérieures doivent passer par la réconciliation du registre
de suppression existant.

## Tests
La suite npm test complète est passée dans l'environnement de développement
(Node 24). L'ancien test V5.4 de télécommande a utilisé une interface réseau
simulée, car l'environnement ne permet pas l'énumération physique des interfaces.
La validation visuelle des cinq phases a été faite par l'exploitant sur Windows.
Une vérification HTTP séparée sous Ubuntu et un contrôle de santé en production
sont nécessaires avant de déclarer la mise à jour déployée.
