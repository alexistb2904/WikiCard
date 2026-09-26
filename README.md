<div align="center">

<img src="./apps/web/public/brand-logo.png" alt="WikiCard" width="260" />

### L'encyclopédie devient un jeu de cartes.

**Ouvre des packs issus de Wikipédia, collectionne des cartes, construis tes decks, rejoins une guilde et affronte d'autres joueurs.**

<p>
  <a href="#-démarrage-rapide"><strong>Démarrer en local</strong></a>
  ·
  <a href="#-architecture"><strong>Architecture</strong></a>
  ·
  <a href="./docs/"><strong>Documentation</strong></a>
</p>

</div>
<img width="1610" height="1175" alt="image" src="https://github.com/user-attachments/assets/27e2b92a-53ce-4990-bb1f-649b712250ec" />
<img width="1610" height="1140" alt="image" src="https://github.com/user-attachments/assets/a6c3a2dd-182d-4f82-b8f8-0e1e28feb93b" />
<img width="1575" height="1101" alt="image" src="https://github.com/user-attachments/assets/27c891a2-87bf-4ba9-a30c-484917a23951" />

---

## ✨ Le concept

WikiCard transforme les articles de **Wikipédia francophone** en cartes à collectionner et à jouer.

Chaque carte est construite à partir de signaux encyclopédiques réels popularité, ancienneté, références, langues, liens, catégories et métadonnées puis passe dans les moteurs de **rareté** et de **statistiques** de WikiCard.

<table>
<tr>
<td width="33%" align="center">

### 📚 Explorer

Des millions d'articles Wikipédia FR peuvent alimenter progressivement le catalogue.

</td>
<td width="33%" align="center">

### 🃏 Collectionner

Ouvre des packs, complète ta collection, crée des decks et échange via les enchères.

</td>
<td width="33%" align="center">

### ⚔️ Jouer

Combats tour par tour, guildes, classements, quêtes et progression multijoueur.

</td>
</tr>
</table>

## Fonctionnement

```text
Explorer Wikipédia
       ↓
Ouvrir des packs
       ↓
Collectionner des cartes
       ↓
Construire un deck de 5 cartes
       ↓
Combattre / progresser / compléter des quêtes
       ↓
Gagner des crédits et améliorer sa collection
       ↓
Enchères · Guildes · Classements
```

## 🛠️ Stack technique

<div align="center">

<img src="https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
<img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 8" />
<img src="https://img.shields.io/badge/TanStack-Router%20%2B%20Query-FF4154?style=flat-square" alt="TanStack Router + Query" />
<img src="https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white" alt="Fastify 5" />
<img src="https://img.shields.io/badge/Prisma-7-2D3748?style=flat-square&logo=prisma&logoColor=white" alt="Prisma 7" />
<img src="https://img.shields.io/badge/PostgreSQL-17-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 17" />
<img src="https://img.shields.io/badge/Redis-8-DC382D?style=flat-square&logo=redis&logoColor=white" alt="Redis 8" />
<img src="https://img.shields.io/badge/Socket.IO-4-010101?style=flat-square&logo=socketdotio&logoColor=white" alt="Socket.IO 4" />
<img src="https://img.shields.io/badge/BullMQ-6-EA580C?style=flat-square" alt="BullMQ 6" />
<img src="https://img.shields.io/badge/Docker-ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker ready" />
<img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5" />

</div>

## 🏗️ Architecture

```text
WikiCard
├── apps/
│   ├── web/        React · Vite · TanStack · Framer Motion
│   └── api/        Fastify · Prisma · Socket.IO · BullMQ
│
├── packages/
│   └── shared/     Types + moteurs déterministes
│
├── infra/
│   └── nginx/      SPA · API · WebSocket · healthcheck
│
├── loadtest/       Scénarios k6
└── docs/           Architecture et documentation métier
```

## 🚀 Démarrage rapide

### Prérequis

- **Node.js 22+**
- **pnpm 10.17+**
- **PostgreSQL 17+**
- **Redis 8+**
- Docker Compose si tu veux lancer toute la stack conteneurisée

### Installation

```bash
git clone https://github.com/alexistb2904/WikiCard.git
cd WikiCard

cp .env.example .env
pnpm install

pnpm db:generate
pnpm db:migrate
pnpm db:seed

pnpm dev
```

Le frontend écoute par défaut sur **http://localhost:5173** et l'API sur **http://localhost:3001**.

Le seed crée le compte administrateur local `admin@wikicard.local`. Son mot de passe doit être défini via `SEED_ADMIN_PASSWORD` dans l'environnement avant d'exécuter le seed.

### Commandes utiles

```bash
pnpm dev
pnpm build
pnpm lint
pnpm typecheck
pnpm test
```

## 🐳 Docker

```bash
cp .env.example .env

docker compose build
docker compose up -d postgres redis migrate api worker web

# Seed optionnel
docker compose run --rm api pnpm --filter @wikicard/api prisma:seed
```

Le service `migrate` applique les migrations avant le démarrage de l'API. Le worker est séparé de l'API afin de pouvoir scaler indépendamment les imports Wikipédia et les jobs économiques.

<details>
<summary><strong>🔎 Healthchecks, SEO et déploiement Coolify</strong></summary>

### Healthchecks

Le service web expose deux probes distinctes :

```text
GET /healthz
GET /readyz
```

`/healthz` vérifie uniquement que Nginx répond. C'est volontaire : Traefik ne doit pas retirer tout le frontend du routage si PostgreSQL, Redis ou l'API connaissent une panne temporaire.

`/readyz` est le probe profond : Nginx interroge `GET /ready` sur l'API, qui vérifie à son tour **PostgreSQL** et **Redis**.

Pour le service public dans Coolify, utiliser uniquement :

```text
/healthz
```

Les images `web` et `api` disposent également d'un `HEALTHCHECK` Docker.

### SEO

La partie publique fournit notamment :

- `/robots.txt`
- `/sitemap.xml`
- URL canoniques
- vrais statuts HTTP 404 pour les routes inconnues
- `noindex` sur les zones authentifiées
- métadonnées adaptées au partage et à l'indexation

La landing page publique est `/`. Le jeu authentifié commence à `/play`.

### Topologie de production

Déployer :

```text
postgres
redis
migrate
api
worker
web
```

Si le reverse proxy fourni est utilisé, seul `web` doit être exposé publiquement.

</details>

<details>
<summary><strong>🌍 Pipeline Wikipédia FR</strong></summary>

WikiCard ne scrape pas les pages HTML de Wikipédia.

Le pipeline s'appuie sur les APIs Wikimedia et, pour les imports massifs, sur les dumps Wikipédia FR. Les articles disposant d'un contenu encyclopédique exploitable peuvent être catalogués même sans image une illustration de remplacement est alors utilisée côté jeu.

### Import bulk

Après génération du fichier avec `tools/frwiki-exporter` :

```bash
pnpm --filter @wikicard/api prisma:deploy
pnpm --filter @wikicard/api prisma:generate
pnpm --filter @wikicard/api wikipedia:import -- /data/frwiki-latest.wikicard.ndjson.gz
```

Ajouter `--no-cards` pour importer uniquement le catalogue d'articles.

</details>

<details>
<summary><strong>🗄️ Production avec PostgreSQL externe</strong></summary>

Utiliser `docker-compose.external-db.yml`.

Il démarre Redis, les migrations, l'API, le worker et le web sans lancer de PostgreSQL local.

Variables principales :

```text
DATABASE_URL
REDIS_URL
WEB_ORIGIN
WEB_ORIGINS
WIKIMEDIA_USER_AGENT
SESSION_COOKIE_NAME
REFRESH_COOKIE_NAME
ACCESS_TTL_SECONDS
STANDARD_SESSION_TTL_SECONDS
REFRESH_TTL_SECONDS
OAUTH_CALLBACK_ORIGIN
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
DISCORD_CLIENT_ID
DISCORD_CLIENT_SECRET
```

Par défaut, `ACCESS_TTL_SECONDS=14400` renouvelle le jeton d’accès au plus toutes les 4 heures, `STANDARD_SESSION_TTL_SECONDS=36000` garde une connexion standard valide pendant 10 heures, et `REFRESH_TTL_SECONDS=2592000` correspond aux 30 jours de l’option « Rester connecté ». La durée totale de connexion est indépendante du jeton d’accès court, ce qui évite qu’une ancienne valeur de TTL réduise accidentellement une session à quelques minutes.

Les connexions Google et Discord sont optionnelles. Si l’identifiant client ou le secret d’un fournisseur est absent, son bouton reste visible mais désactivé.

En production, garder `WEB_ORIGIN=https://cards.alexistb.com` comme origine canonique et définir :

```text
WEB_ORIGINS=https://cards.alexistb.com,https://wikicard.alexistb.com
```

`WEB_ORIGIN` est automatiquement inclus dans la liste. `WEB_ORIGINS` pilote CORS, la vérification de l’en-tête Origin, Socket.IO, OAuth et les passkeys, tandis que `WEB_ORIGIN` reste l’origine canonique pour les liens générés et le SEO.

Enregistrer les URI de redirection suivantes chez Google et Discord :

```text
https://cards.alexistb.com/api/auth/oauth/google/callback
https://cards.alexistb.com/api/auth/oauth/discord/callback
https://wikicard.alexistb.com/api/auth/oauth/google/callback
https://wikicard.alexistb.com/api/auth/oauth/discord/callback
```

En production derrière le Nginx fourni, `OAUTH_CALLBACK_ORIGIN` peut rester vide : l’API utilise alors l’origine ayant initié le flux OAuth et le préfixe public `/api`. En développement avec l’API exposée directement sur le port 3001, utiliser `OAUTH_CALLBACK_ORIGIN=http://localhost:3001`.

Sur une base vide :

```bash
docker compose -f docker-compose.external-db.yml up --build migrate
docker compose -f docker-compose.external-db.yml up -d --build redis api worker web
```

Pour transférer un catalogue existant, restaurer les tables nécessaires avec un client PostgreSQL compatible avec la version de la base et vérifier les collisions d'identifiants avant toute restauration sur une production déjà utilisée.

</details>

## 🧪 Tests & qualité

Les tests couvrent notamment les moteurs purs de rareté, statistiques, packs/pity et combat, ainsi que des scénarios d'intégration autour de l'authentification, des sessions, du wallet et de l'ouverture de packs.

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Load test :

```bash
k6 run -e BASE_URL=http://localhost:3001 loadtest/k6.js
```

## 📦 Assets & licences

Les images issues de Wikipédia / Wikimedia restent soumises aux licences de leurs sources respectives.

Les crédits et licences des ressources tierces embarquées dans WikiCard sont détaillés dans [THIRD_PARTY_ASSETS.md](./THIRD_PARTY_ASSETS.md).

## 📄 Licence

Aucune licence open-source n'est accordée implicitement tant qu'un fichier `LICENSE` n'est pas ajouté au repository.

---

<div align="center">

<img src="./apps/web/public/brand-icon.png" alt="WikiCard icon" width="72" />

**WikiCard - Jeu TCG**

Construit avec React, Fastify, PostgreSQL, Redis et beaucoup trop d'articles Wikipédia.

</div>
