# Third-party assets

WikiCard n'embarque actuellement aucun son, musique, illustration ou texture propriétaire provenant d'un tiers.

## Wikimedia

Les artworks de cartes sont chargés à partir des URLs retournées par les APIs officielles de Wikipédia/Wikimedia. Chaque fichier conserve sa propre licence et ses propres obligations d'attribution sur Wikimedia Commons ou Wikipédia. WikiCard stocke l'URL source ; un déploiement public doit afficher les informations de licence/attribution de chaque média lorsque requis.

- Wikipédia francophone / contenu : licences indiquées par Wikimedia, principalement CC BY-SA pour le texte.
- Wikimedia Commons / médias : licence propre à chaque fichier (CC, domaine public, etc.).

## Audio

Les SFX de gameplay sont servis localement depuis `apps/web/public/audio/` et déclarés dans `apps/web/src/stores/audio.ts`.
Les variantes fournies pour l'ouverture de paquet, le glissement et la sortie des cartes doivent conserver leurs noms d'origine :

- `cards-pack-open-1.ogg` et `cards-pack-open-2.ogg`
- `card-slide-1.ogg` à `card-slide-8.ogg`
- `cards-pack-take-out-1.ogg` et `cards-pack-take-out-2.ogg`

Les autres effets restent chargés depuis les sources externes déjà utilisées par le MVP, avec leurs licences respectives.

## Icônes et bibliothèques

- Lucide React : ISC License.
- React, Vite, TanStack, Fastify, Prisma, BullMQ, Socket.IO, Tailwind CSS, Framer Motion et autres dépendances : voir leurs licences respectives dans leurs distributions npm.
# WikiCard Arena

Les effets OGG du plateau proviennent des packs Kenney Casino Audio, Interface Sounds et Impact Sounds fournis pour cette fonctionnalité (licences incluses aux archives source). La texture de bois sombre et l'environnement `studio_small_03_2k.exr` ont été fournis avec le brief ; seuls des dérivés web optimisés sont livrés dans `apps/web/public/battle/`. Le FBX de table et sa texture atlas n'ont pas été livrés au navigateur.
