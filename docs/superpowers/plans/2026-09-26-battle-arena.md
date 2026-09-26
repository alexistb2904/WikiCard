# Plan d'implémentation — WikiCard Arena

1. Auditer et figer le contrat : version du moteur, rotation des zones, forme des snapshots, politique Scout et égalités. Vérifier les formats hérités.
2. Ajouter des tests échouant sur la résolution des zones, Boost temporaire, Déplacement adjacent, points, égalités, timeout et confidentialité. Implémenter le moteur pur dans `packages/shared/src/arena-engine.ts`.
3. Ajouter une migration non destructive et des champs Prisma pour les decks figés, choix scellés, délais et Focus. Faire porter à PostgreSQL les états critiques.
4. Ajouter les services transactionnels de création, acceptation, Scout, choix, rattrapage AFK et résolution idempotente ; étendre les routes existantes en gardant la lecture des anciens combats. Tester concurrence et IDOR.
5. Brancher le worker BullMQ au timer durable et Socket.IO sur les événements sans fuite. Tester refresh et reconnexion.
6. Implémenter le plateau Three.js lazy loaded, les cartes physiques et l'interface DOM. Brancher la même interface d'action sur le fallback 2D et le rendu mobile.
7. Trier les assets joints, convertir EXR et bois, choisir les sons et les intégrer au store audio ; mesurer les poids livrés.
8. Vérifier plusieurs scénarios de jeu, sécurité, performance, accessibilité et maintenance ; exécuter typecheck, lint, tests et builds. Corriger les erreurs ; faire des commits par phase sans fusionner `main`.
