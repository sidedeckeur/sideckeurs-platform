# Sideckeurs — phase 4 : recherche et Discord

## Catalogue

La recherche utilise le catalogue local existant. Elle accepte les noms anglais
et les traductions françaises disponibles, avec filtre de rareté. Les images
passent par le cache Sideckeurs. Les illustrations alternatives sont conservées
dans les listes de cartes recherchées ; les decklists utilisent l'identifiant
canonique de la carte pour conserver la compatibilité YDK.

`STM_CARD_SYNC=1` active la synchronisation normale. `STM_CARD_SYNC_FR=1`
active en plus la récupération des noms français. Si la source française
échoue, le catalogue anglais et les traductions précédemment disponibles
restent utilisables. `GET /api/cards/status` indique notamment `frenchNames`.

## Activation Discord (après validation en local)

Les commandes ne sont pas actives par défaut. Elles n'exigent pas de compte
Sideckeurs pour les recherches publiques et les listes volontairement partagées.

1. Créer une application dans le Discord Developer Portal.
2. Renseigner côté serveur `STM_DISCORD_APPLICATION_ID` (Application ID),
   `STM_DISCORD_PUBLIC_KEY` (Public Key), ainsi que le `STM_ORIGIN` HTTPS déjà
   utilisé par Sideckeurs. Conserver les autres configurations et protections.
3. Définir l'Interactions Endpoint URL à
   `https://<domaine-sideckeurs>/api/discord/interactions`. L'endpoint vérifie
   les signatures Ed25519 et répond aux PING signés. Le proxy doit transmettre
   le corps brut et les deux en-têtes de signature, sans exiger de cookie ni
   d'en-tête Origin pour cet endpoint uniquement.
4. Dans un terminal privé, configurer temporairement `STM_DISCORD_BOT_TOKEN`
   et `STM_DISCORD_APPLICATION_ID`, puis exécuter `node discord-register.mjs`.
   `STM_DISCORD_TEST_GUILD` est facultatif (ID du serveur Discord de test pour
   une inscription locale à celui-ci). Retirer le jeton de l'environnement
   après inscription. Ne jamais le publier, l'inclure dans un ZIP ou un dépôt.
5. Installer l'application dans le serveur Discord choisi avec la portée
   `applications.commands` (et `bot` si le mode d'installation l'exige).
   Aucune permission d'administration ou lecture de messages n'est requise.
6. Essayer `/carte nom:Ash Blossom` ou `/liste lien:<lien partagé>`. Pour
   parcourir une longue liste, utiliser l'option `page` (6 cartes par page).

Les commandes ont été testées avec des interactions signées synthétiques.
L'inscription auprès de Discord et l'installation dans un vrai serveur restent
à valider sur l'environnement HTTPS ; un serveur Windows local à 127.0.0.1
n'est pas utilisable comme endpoint public. Les cartes apparaissent directement
sous forme de réponses illustrées aux commandes, et non par envoi automatique
à un salon depuis le site. Désactiver le lien empêche les nouvelles consultations
mais ne peut pas rétracter les messages déjà publiés dans Discord.
