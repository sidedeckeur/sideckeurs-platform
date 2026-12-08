# Sideckeurs V7.2 — dépôt privé

Cette archive est une version de préparation, pas un feu vert pour la publication publique. Extraire tous les fichiers, y compris `.gitignore` et `.env.example`, dans le dossier cloné. Ne jamais y copier la base réelle, les sauvegardes, les clés ni les médias privés. Dans GitHub Desktop vérifier les fichiers avant Commit puis Push. Le dépôt doit rester privé.

## Essai local
Node.js 22 : `npm start` ou Lancer.bat. http://127.0.0.1:8766. `npm test` lance les 37 scripts. Ne jamais lancer deux serveurs sur une même base. Pour migrer localement, serveur arrêté et hors dépôt de préférence, vérifier une copie avec `node migration-check.mjs chemin-vers-copie.json`. Ce contrôle ne convertit pas une base vers un service cloud.

## Préparation hébergement
`STM_MODE=local` par défaut. `node --env-file=.env local.mjs` charge les variables si un fichier privé a été créé. Le mode staging exige STM_ORIGIN (origine HTTPS exacte), RESEND_API_KEY et STM_MAIL_FROM; le serveur écoute seulement en loopback, le port LAN est désactivé. Un proxy HTTPS de confiance et un stockage durable restent nécessaires. Ne pas publier ce staging sur Internet avant revue. Le mode public et npm run deploy restent bloqués. Le Worker historique n'est pas une cible de déploiement fonctionnelle. Les quotas du service de courriel et la vérification de l'expéditeur sont à confirmer.

## Médias
Les deux MP3 Master Duel sont remplacés par des tonalités générées localement. Les images de marque et les dés/pièce historiques sont conservés; leur provenance et les droits de publication doivent être confirmés. Ne pas importer de médias sans autorisation. Les images externes de cartes et conditions des API restent à auditer.

## Limites
Les cookies Secure sont activés en staging; le courriel réel n'a pas été envoyé ni testé. La limitation par IP est en mémoire, non distribuée; adapter au proxy avant mise en ligne. CSP partielle, pas d'audit XSS exhaustif. Signatures média contrôlées à l'entrée HTTP, pas de décodage complet ni antivirus. Export partiel, suppression des données actives avec anonymisation du participant, sauvegardes historiques et références dans les compositions d'autres utilisateurs non purgées; suppression refusée si tournois possédés. Les politiques sont des brouillons. Aucune assurance de conformité juridique. La confidentialité, l'hébergement, les sauvegardes distantes, la migration, les liens publics et la sécurité doivent être testés en staging avant publication.
