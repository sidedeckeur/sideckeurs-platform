# V7.2.9 phase 5 révisée — Inventaire et prêts indépendants

## Inventaire
- Sélectionner une illustration depuis la recherche ajoute immédiatement un
  exemplaire, sans rareté initiale. La collection est une liste paginée, avec
  recherche et édition de la rareté et de la quantité sur chaque ligne.
- Les raretés connues sont proposées depuis le catalogue local. Une rareté peut
  être saisie manuellement. Les variantes identiques (carte, illustration,
  rareté) fusionnent en additionnant les quantités.
- Les amis réciproques voient uniquement les quantités possédées déclarées
  correspondant aux cartes recherchées et à la rareté indiquée, le cas échéant.
  La disponibilité réelle doit être confirmée auprès de l'ami ; aucune
  information sur ses prêts n'est exposée à des tiers.

## Prêts et emprunts
- Fonction indépendante de l'inventaire. Dans Prêts, choisir l'ami emprunteur ;
  dans Emprunts, choisir l'ami propriétaire. Sélectionner n'importe quelle carte
  du catalogue, ou saisir son nom manuellement si elle est absente du catalogue.
- Rareté facultative et quantité par ligne, jusqu'à 30 lignes par fiche. Les
  deux joueurs concernés voient le propriétaire, l'emprunteur et l'auteur de
  l'enregistrement ; chacun peut noter un retour partiel ou complet, sans
  approbation supplémentaire. La dernière mise à jour est attribuée.
- Les prêts et retours ne modifient ni ne réservent les quantités de l'inventaire.
  Ils ne nécessitent aucun stock ni aucune carte préalablement enregistrée.
- Les prêts en cours restent consultables et clôturables après la fin de
  l'amitié. Les anciens enregistrements de la première version de la phase 5
  sont lisibles et retournables (identifiants de ligne historiques conservés).
- Limites : 2 000 variantes par inventaire ; 100 fiches actives et 2 000 fiches
  conservées par participant ; 9 999 exemplaires par ligne.
- Les données du compte, de l'inventaire et des prêts sont sauvegardées dans le
  stockage atomique existant. L'export personnel contient ses fiches. La
  suppression du propriétaire retire ses fiches ; celle de l'emprunteur
  anonymise ses références, y compris l'auteur de l'enregistrement et de la
  dernière mise à jour, sans inventer de retour.

## Validation
`node test-v729-phase5.mjs` couvre les ajouts sans rareté, l'édition, la fusion
des variantes, les accès privés, les fiches indépendantes dans les deux sens,
la saisie manuelle, les retours par les deux participants, la compatibilité
historique, la persistance, l'export et la suppression. La validation visuelle
reste à faire sur le serveur local Windows.

## Avant production
Revoir la politique de confidentialité et les conditions applicables pour
décrire le partage automatique des correspondances d'inventaire, limité aux
amis, ainsi que le suivi des prêts partagé par les deux participants.
Le patch local ne change pas la version des acceptations existantes.
