# WikiCard Arena 3D

## Règles et versions

Les défis créés à partir de cette version utilisent `arena-v1`. Les combats `duel-v1` et `duel-v2` conservent leur résolution et leur écran historique. Chaque joueur engage un deck de cinq cartes. Avant le premier tour, les deux joueurs passent par un briefing obligatoire en cinq étapes avec exemples visuels ; aucun chrono de jeu ne tourne pendant cette phase. Quand les deux joueurs ont confirmé « Je suis prêt », le serveur crée l’échéance autoritaire de vingt secondes du tour 1. À chaque tour, le joueur choisit ensuite une carte non jouée, une zone et au plus une action Focus. Les choix sont scellés jusqu’à ce que les deux soient prêts ou que les vingt secondes expirent.

Les trois zones emploient ATK, DEF et PWR. La rotation est publique : tour 1 `ATK / DEF / PWR`, tour 2 `PWR / ATK / DEF`, tour 3 `DEF / PWR / ATK`, puis répétition. Une carte reste dans sa zone. Après chaque tour, la plus grande somme de la statistique active gagne un point par zone. Une zone vide ou à égalité vaut zéro. Les cinq tours se jouent même si une avance ne peut plus être rattrapée.

Les joueurs commencent avec trois Focus. `BOOST` ajoute 20 % (arrondi à l'entier) de la statistique active de la carte jouée pour ce tour seulement. `MOVE` déplace une carte du joueur posée lors d'un tour précédent vers une zone adjacente. `SCOUT` est une demande avant de verrouiller sa carte ; il donne uniquement la zone adverse si celle-ci est déjà verrouillée. Si l'adversaire se verrouille ensuite, le snapshot privé révèle cette zone. Une demande Scout interdit Boost et Déplacement au même tour. Si Scout n'obtient aucune information avant la fin du timer, le Focus est tout de même dépensé.

Un joueur AFK reçoit une carte et une zone légales choisies de façon déterministe ; aucun Focus n'est dépensé automatiquement. Le compteur AFK est conservé, sans abandon automatique pour ce MVP. À l'issue du tour 5 : points cumulés, zones gagnées, somme des valeurs gagnantes, puis nul. La première clé d'égalité reproduit mathématiquement les points puisque chaque zone gagnée vaut exactement un point ; elle est conservée explicitement dans le journal pour préparer d'autres modes.

## États et base de données

La machine durable est `PENDING → ACTIVE/CHOOSING → ACTIVE/LOCKED pour chaque joueur → COMPLETED`. `REVEAL` et `RESOLVE` sont une même transaction serveur après deux actions ou expiration ; le client peut animer la révélation indépendamment du commit. Le client n'écrit jamais un score, une règle ni une échéance.

Migration `20260925234500_battle_arena` : `Battle.currentTurn` et `turnDeadline`, `BattlePlayer.focus`, `afkStreak` et `arenaDeck`, tables `BattleArenaAction` et `BattleArenaScout`. La migration additive `20260926113500_arena_briefing_ready` ajoute ensuite `BattlePlayer.arenaReadyAt`. Le snapshot du deck garde ID et ATK/DEF/PWR figés lorsque le défi est créé/accepté. Les combats déjà terminés ne changent pas de format.

Les transactions verrouillent la ligne `Battle` avant mutation. `BattleArenaAction` est unique par combat, tour et utilisateur. Une répétition identique avant la fin du tour est idempotente ; une autre action est refusée. `BattleTurn` garde les choix publiés et le résultat, le plateau, les scores et les valeurs de départage. La résolution est unique grâce au verrou, à l'index `(battleId, turn)` et à la progression de `currentTurn` dans la même transaction. Le deck est verrouillé lors de la création et de l'acceptation, en cohérence avec la protection existante contre sa modification pendant un combat. Une fois son briefing terminé, chaque joueur peut verrouiller son premier coup sans attendre l'autre ; le chrono autoritaire reste toutefois arrêté jusqu'à ce que les deux joueurs aient confirmé les règles.

## API et temps réel

- `POST /battles/:id/ready` : confirme la fin du briefing pour le joueur authentifié. Le deuxième acquittement démarre le timer du tour 1 ; les répétitions sont idempotentes.
- `POST /battles/:id/actions` : `{ turn, cardInstanceId, zone, focus? }` ; `focus` vaut `null`, `{ type: "BOOST" }` ou `{ type: "MOVE", cardId, to }`.
- `POST /battles/:id/scout` : `{ turn }` ; réponse privée `{ scoutZone }`.
- `GET /battles/:id` : historique, métadonnées publiques et `arena` reconstruit pour l'utilisateur authentifié. `arena.ownAction` est privé. `arena.opponentReady` est un booléen. `arena.scoutZone` reste nul sans Scout personnel. `arena.visibleCards` comprend uniquement les cartes déjà révélées.
- Le champ `serverNow` permet au HUD de compenser le décalage de l'horloge locale. La projection des joueurs supprime entièrement le deck, le Focus courant et le compteur AFK adverses ; l'acceptation renvoie uniquement l'identité et l'état du défi. La main du joueur provient du snapshot de deck figé, même si l'inventaire change ensuite.
- `battle:update` sur la room Socket.IO authentifiée indique qu'il faut relire le snapshot ; son contenu ne comporte ni carte ni zone secrète. `battle:presence` signale les connexions et déconnexions sans modifier le timer. La connexion rejoint la room après validation de la session et de la participation au combat. Un refresh reconstruit le plateau depuis `BattleTurn.result.board`.

Le worker BullMQ déclenche un job différé par tour. Une recherche des échéances expirées toutes les dix secondes rattrape les jobs manqués. Une lecture du combat rattrape aussi le timer après un redémarrage. Les choix ne vivent pas uniquement dans Redis.

## Frontend et assets

`apps/web/src/features/battle-arena` contient l'interface DOM, le fallback 2D et le rendu Three.js. `BattleArena3D` est importé en lazy loading et son Canvas utilise `frameloop="demand"`. La qualité `FULL` ajoute environnement et ombres, `REDUCED` coupe les coûts principaux, `2D` garde toutes les interactions. `prefers-reduced-motion` active une qualité réduite et supprime les longs déplacements. Les commandes, le temps, les zones, la main, les messages d'erreur et `CardDetailModal` sont dans le DOM.

Les ressources jointes sont réduites à `dark-wood-512.webp` (texture bois, 512 px), `studio-small-512.webp` (EXR converti en environnement de réflexion sans background visible) et sept sons Kenney OGG. Le FBX fourni a été inspecté ; sa texture est une atlas de modèle, alors que la table simple se reconstruit en quelques géométries Three.js et réduit le poids du navigateur. Le dos du deck, les jetons et les cartes physiques sont procéduraux. Les nouveaux sons passent par le store audio existant, avec les mêmes réglages master, SFX et mute.

## Ajouter une action Focus

1. Définir son coût et ses règles dans `packages/shared/src/arena-engine.ts`, avec tests de validation et de résolution.
2. Valider son intention dans le schéma Zod de la route et dans la transaction du service ; ne jamais accepter une valeur de stat ou de score du client.
3. Mettre à jour l'action scellée et la projection privée, puis les contrôles DOM et l'effet visuel.
4. Tester répétitions, concurrence, timer, reconnexion et absence de fuite avant la révélation.
