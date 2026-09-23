# Third-party assets

WikiCard n'embarque actuellement aucun son, musique, illustration ou texture propriétaire provenant d'un tiers.

## Wikimedia

Les artworks de cartes sont chargés à partir des URLs retournées par les APIs officielles de Wikipédia/Wikimedia. Chaque fichier conserve sa propre licence et ses propres obligations d'attribution sur Wikimedia Commons ou Wikipédia. WikiCard stocke l'URL source ; un déploiement public doit afficher les informations de licence/attribution de chaque média lorsque requis.

- Wikipédia francophone / contenu : licences indiquées par Wikimedia, principalement CC BY-SA pour le texte.
- Wikimedia Commons / médias : licence propre à chaque fichier (CC, domaine public, etc.).

## Audio

Les SFX MVP sont synthétisés localement à l'exécution avec la Web Audio API (`apps/web/src/stores/audio.ts`). Aucun fichier audio tiers n'est distribué.

## Icônes et bibliothèques

- Lucide React : ISC License.
- React, Vite, TanStack, Fastify, Prisma, BullMQ, Socket.IO, Tailwind CSS, Framer Motion et autres dépendances : voir leurs licences respectives dans leurs distributions npm.
