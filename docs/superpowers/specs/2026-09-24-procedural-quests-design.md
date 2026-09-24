# Quêtes procédurales sans administration

## Objectif

Remplacer les cinq quêtes écrites à la main dans le seed par un catalogue
généré par le serveur. Les objectifs doivent encourager les boucles normales du
jeu sans exiger une activité excessive. Les administrateurs ne peuvent ni
consulter ni modifier ce catalogue depuis la console.

## Catalogue et équilibre

Un module dédié expose des modèles de quête versionnés et déterministes. À
l'initialisation, il dérive les clés, textes, cibles et récompenses puis les
upsert dans `Quest`; les clés stables permettent de mettre à jour le catalogue
sans créer de doublons.

Les modèles portent sur :

- ouvrir des packs ;
- obtenir des cartes, avec filtre de rareté (notamment BASIC) ;
- gagner des combats ;
- mettre une carte en vente ;
- vendre une carte à la clôture d'une enchère ;
- acheter une carte à la clôture d'une enchère.

Les quotidiennes demandent une seule action sociale ou de combat, ou 2 à 5
cartes/packs. Les hebdomadaires utilisent des cibles de 3 à 5 pour les actions
à forte friction et de 10 à 20 pour les cartes. Les crédits, XP et éventuels
packs sont calculés à partir d'un coefficient de difficulté : une quête à forte
friction est mieux récompensée sans dépasser la valeur d'une activité normale.
Les modèles ne sont pas tirés aléatoirement par joueur : tous les joueurs
voient le même catalogue pour une période, ce qui évite les avantages ou les
objectifs impossibles à comparer.

## Succès de collection

Le succès « collectionneur Basic » cible le lot de cartes BASIC actives au
moment où le catalogue est initialisé. Sa liste d'identifiants est enregistrée
dans `Quest.metadata`, son objectif est le nombre de définitions distinctes et
la progression compte les exemplaires distincts détenus. Ainsi, une extension
future du catalogue Wikipédia ne rend pas un succès en cours impossible. La
vérification est exécutée à l'obtention d'une carte ainsi qu'au chargement des
quêtes, ce qui couvre les collections déjà complètes.

## Événements et progression

`recordGameEvent` reste la porte d'entrée idempotente. Le service de marché
émet :

- `LIST_CARD` après la création d'une enchère ;
- `SELL_CARD` pour le vendeur après une clôture avec gagnant ;
- `BUY_CARD` pour le gagnant après cette même clôture.

L'idempotency key est dérivée de l'identifiant d'enchère et du rôle de l'acteur.
Les événements de pack et de combat existants sont conservés. Les filtres de
rareté continuent d'utiliser `Quest.metadata.rarity`.

## Administration

L'onglet « Quêtes » est retiré de `AdminPage`, avec son endpoint de lecture et
son endpoint de modification. La fiche joueur conserve seulement l'historique
de progression en lecture seule. Aucune route administrateur ne permet de
modifier titre, cible, récompense ou état des quêtes.

## Tests

Les tests doivent vérifier :

- la génération déterministe, l'unicité des clés et les bornes des cibles et
  récompenses ;
- le filtre BASIC à l'obtention ;
- l'émission idempotente des événements de mise en vente, vente et achat ;
- l'achèvement du lot BASIC à partir de définitions distinctes ;
- l'absence des routes d'administration des quêtes et de leur entrée dans la
  console web.
