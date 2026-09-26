# WikiCard Arena — conception

## Intention

Les nouveaux défis deviennent des duels tactiques de cinq tours et trois zones, lisibles sur téléphone et ordinateur. Les anciens duels restent consultables avec leur moteur historique. Le serveur garde le contrôle des règles, des délais, des choix secrets et du résultat ; le client anime uniquement les états reçus.

## Règles

- Un deck comporte cinq instances figées lors de la création ou de l'acceptation du défi. Une carte est jouée exactement une fois et reste sur sa zone.
- Les zones gauche, centre, droite utilisent une rotation publique et déterministe de ATK, DEF et PWR. Le tour suivant est annoncé.
- Chaque zone rapporte un point par tour au joueur dont le total des cartes présentes est strictement supérieur à celui de l'adversaire. Une zone vide ou à égalité ne rapporte rien.
- Boost coûte un Focus et ajoute 20 % à la valeur de la carte jouée pour le tour actuel seulement. Déplacement coûte un Focus et déplace une ancienne carte vers une zone adjacente. Scout coûte un Focus et peut être demandé une fois avant de verrouiller sa carte ; si l'adversaire est prêt, seule sa zone est révélée à ce joueur. Sinon elle devient visible quand il se verrouille, tant que le tour est en cours.
- Chaque joueur commence avec trois Focus. Une seule action Focus est permise par tour. Scout doit être utilisé avant le verrouillage ; Boost et Déplacement accompagnent la carte jouée.
- Au bout de vingt secondes, le serveur choisit une carte légale et une zone déterministes sans Focus. Après cinq tours, égalité départagée par zones gagnées, puis somme des valeurs gagnantes, puis match nul. Deux tours AFK consécutifs sont signalés, sans victoire automatique pour conserver les cinq tours.

## Persistance et protocole

- Une version `arena-v1` distingue les nouveaux combats de `duel-v1` et `duel-v2`.
- La table Battle porte le tour et son échéance ; BattlePlayer porte Focus, compteur AFK et snapshot du deck ; une nouvelle table BattleArenaAction porte la décision scellée, unique par joueur et tour. Les BattleTurn continuent de stocker un journal immuable de la résolution, du score et du plateau.
- Les mutations verrouillent la ligne Battle dans une transaction PostgreSQL. Une tentative répétée avec le même choix est idempotente ; un choix différent est refusé. Une résolution ne peut créer qu'un BattleTurn par numéro. Les notifications et récompenses restent uniques.
- Les clients récupèrent un snapshot par GET, recalculé pour l'identité du joueur, et reçoivent des événements Socket.IO signalant une mise à jour. Un joueur ne reçoit jamais la carte, la zone ni le Focus choisi par l'adversaire avant la révélation ; Scout reçoit sa zone par canal utilisateur authentifié.
- Un job différé et un rattrapage des échéances expirées assurent la progression après une déconnexion, un redémarrage ou une requête tardive.

## Présentation

- Une feature React isolée fournit HUD DOM, main DOM accessible et plateau Three.js chargé seulement pour un combat `arena-v1` actif. Le mode réduit baisse le coût de rendu et le fallback 2D conserve toutes les actions. Les cartes posées ouvrent `CardDetailModal`.
- La table est procédurale en bois sombre et feutre vert, avec textures jointes si leur poids reste maîtrisé ; l'EXR est converti en environnement léger non visible. Les sons Kenney sélectionnés passent par le store Howler existant.
- La qualité tient compte du matériel et de `prefers-reduced-motion` ; le WebGL peut échouer sans bloquer le duel. Les anciens combats restent rendus par la page actuelle.

## Vérification

Tests unitaires du moteur et tests de contrats API pour concurrence, accès, expiration, reconnexion et confidentialité. Puis typecheck, lint, suites de tests, build et inspection des assets, du responsive et des listeners.
