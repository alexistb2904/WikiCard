# WikiCard

WikiCard transforme les articles de **Wikipédia francophone** en cartes à collectionner et à jouer. L'application combine collection, packs, quêtes, marché aux enchères, decks, duels multijoueurs, guildes et administration d'économie dans une interface pensée comme un jeu plutôt qu'un dashboard CRUD.

> Le concept général s'inspire du fait de transformer Wikipédia en cartes, mais WikiCard possède son propre design, ses propres moteurs de rareté/stats/combat et son architecture.

## MVP implémenté

- Auth sécurisée : Argon2id, sessions opaques en cookies HttpOnly, rotation refresh, reset, suppression de compte.
- Import **fr.wikipedia.org** : recherche, catalogue `allpages` namespace 0, résumés, images, catégories, backlinks, pageviews Wikimedia, ancienneté, références, langues et métadonnées Wikidata.
- `RarityEngine` France-first, multi-facteurs, déterministe et versionné ; recalcul des cartes existantes et overrides admin préservés.
- `CardStatsEngine` ATK/DEF/Power 0–10 000, déterministe et versionné.
- Packs : 5 cartes, distribution configurable, rareté tirée avant la carte, pity, régénération paresseuse 2/min jusqu'à 20, idempotence serveur.
- Cartes premium animées et pack opening avec reveal différencié Rare/Légendaire/Mythique, Web Audio procédural et `prefers-reduced-motion`.
- Collection filtrable, exemplaires individuels, favoris et statuts d'instance.
- Wallet/ledger transactionnel ; aucune modification de crédits sans `WalletTransaction`.
- Enchères avec réservations de fonds, restitution automatique, anti-sniping et settlement BullMQ.
- Quêtes événementielles idempotentes.
- Decks de 5 instances réelles, validation serveur.
- Duels déterministes/versionnés avec choix simultané, seed, historique des tours et Socket.IO/Redis.
- Guildes, invitations et puissance recalculée avec formule équilibrée.
- Leaderboards et notifications.
- Administration : dashboard, utilisateurs, crédits, cartes, Wikipédia, économie, enchères, quêtes, guildes, combats, jobs, audit logs et configuration.
- Docker/Coolify, PostgreSQL, Redis, worker BullMQ, healthchecks, CI et scénario k6.

## Architecture

```text
apps/
  api/        Fastify + Prisma + Socket.IO + BullMQ
  web/        React + Vite + TanStack Router/Query
packages/
  shared/     moteurs déterministes et types partagés
infra/
  nginx/      reverse proxy SPA/API/WebSocket
loadtest/     scénarios k6
```

PostgreSQL est la source durable. Redis ne contient que du cache, de la coordination éphémère, les choix de combat en attente et les queues. L'API reste stateless et peut être répliquée derrière un load balancer.

Voir [docs/architecture.md](docs/architecture.md), [docs/rarity-engine.md](docs/rarity-engine.md), [docs/game-economy.md](docs/game-economy.md), [docs/battle-engine.md](docs/battle-engine.md) et [docs/security.md](docs/security.md).

## Prérequis

- Node.js 22+
- pnpm 10.17+
- PostgreSQL 17+
- Redis 8+
- Docker Compose (optionnel)

## Démarrage local

```bash
cp .env.example .env
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Le frontend écoute par défaut sur `http://localhost:5173`, l'API sur `http://localhost:3001`.

Le seed hydrate de vraies pages Wikipédia FR. `WIKICARD_SEED_CARD_COUNT=120` par défaut ; réduire cette valeur pour un seed rapide ou l'augmenter jusqu'à la liste de démonstration incluse.

Comptes de démonstration créés par le seed :

- `admin@wikicard.local` / `WikiCard-Admin-2026!`
- `alice@wikicard.local` / `WikiCard-Demo-2026!`
- `bob@wikicard.local` / `WikiCard-Demo-2026!`

Changez ces secrets hors environnement local.

## Docker

```bash
cp .env.example .env
docker compose build
docker compose up -d postgres redis migrate api worker web
# seed optionnel
docker compose run --rm api pnpm --filter @wikicard/api prisma:seed
```

Le service `migrate` exécute `prisma migrate deploy` avant l'API. Le worker est indépendant afin de scaler l'import Wikipédia et les jobs économiques séparément.

## Variables importantes

`DATABASE_URL`, `REDIS_URL`, `WEB_ORIGIN`, `VITE_API_URL`, `WIKIMEDIA_USER_AGENT`, TTL de session/refresh et noms de cookies sont documentés dans `.env.example`.

En production, utilisez une origine HTTPS, un `WIKIMEDIA_USER_AGENT` identifiant clairement l'application et des secrets/credentials fournis par le gestionnaire de secrets de la plateforme. `WEB_ORIGIN` est aussi injecté au build du frontend comme `VITE_SITE_URL` afin de produire des URL canoniques stables dans les métadonnées SEO.

## Wikipédia FR à grande échelle

WikiCard ne scrape pas les pages HTML. Le worker parcourt `list=allpages&apnamespace=0&apfilterredir=nonredirects`, ce qui permet de couvrir progressivement les millions d'articles du Wikipédia français. Les articles ayant une introduction exploitable sont catalogués par lots même sans image ; les pages sans description, trop courtes ou d'homonymie sont écartées. Les cartes sans image utilisent une illustration de remplacement. L'hydratation coûteuse est effectuée en queue et mise à jour périodiquement. L'affichage d'une carte ne déclenche jamais une requête Wikimedia.

L'admin peut lancer :

- synchronisation d'une page ;
- reprise du catalogue complet et arrêt du scan en cours depuis l'administration ;
- recalcul d'une carte ;
- rafraîchissement des cartes devenues anciennes.

Le worker reclasse progressivement les cartes déjà hydratées avec la version actuelle du moteur de rareté, à partir des signaux enregistrés, sans nouveaux appels Wikimedia. Les overrides de rareté et de statistiques restent prioritaires.

## Tests et qualité

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Les tests couvrent les moteurs purs (rareté, stats, packs/pity, combat) et un test d'intégration vérifie inscription, wallet, ouverture et idempotence d'un pack. GitHub Actions lance aussi la migration sur PostgreSQL et Redis réels avant les checks.

Load test :

```bash
k6 run -e BASE_URL=http://localhost:3001 loadtest/k6.js
```

## Déploiement Coolify

Le frontend expose **`GET /healthz`** sur le port 80 pour le healthcheck Docker/Coolify. Ce endpoint vérifie uniquement que Nginx répond : il reste volontairement indépendant de PostgreSQL/Redis afin que Traefik ne retire pas tout le site du routage si l’API connaît une panne temporaire. Un second endpoint **`GET /readyz`** traverse Nginx puis `GET /ready` sur l’API et vérifie PostgreSQL + Redis pour le diagnostic et le monitoring. Les images Docker `web` et `api` contiennent également un `HEALTHCHECK`, et les deux fichiers Compose déclarent explicitement leurs checks.

Dans Coolify, si un chemin de health check doit être renseigné manuellement pour le service public, utiliser :

```text
/healthz
```

Le frontend sert également `/robots.txt` et `/sitemap.xml`, pose des signaux canoniques, renvoie de vrais HTTP 404 pour les routes inconnues et place les zones authentifiées en `noindex`. La page publique indexable est `/`; le jeu authentifié commence à `/play`.

Déployer les services `postgres`, `redis`, `migrate`, `api`, `worker` et `web` décrits par `docker-compose.yml`. Exposer uniquement `web` publiquement si vous utilisez le reverse proxy fourni. Pour plusieurs instances API, Socket.IO utilise l'adapter Redis et aucun état critique n'est conservé dans le processus Node.

### Production avec PostgreSQL externe

Utiliser `docker-compose.external-db.yml` : il démarre Redis, les migrations, l'API, le worker et le web, sans service PostgreSQL. Fournir `DATABASE_URL` (adresse de la base existante, accessible depuis les conteneurs) et `WEB_ORIGIN` (origine HTTPS publique) comme variables de déploiement. `localhost` dans `DATABASE_URL` désignerait le conteneur, pas le serveur PostgreSQL externe. Le web doit être routé vers le port 80 du service `web` ; l'API reste accessible au web sur le réseau Compose.

Sur une base vide, appliquer d'abord le schéma :

```bash
docker compose -f docker-compose.external-db.yml up --build migrate
```

Pour transférer le catalogue déjà calculé, restaurer l'archive `pg_dump -Fc` depuis un poste qui peut joindre la base externe, avec le client PostgreSQL 17. Ne pas passer directement à `pg_restore` une URL Prisma contenant `?schema=public` ; utiliser les paramètres de connexion PostgreSQL et saisir le mot de passe à l'invite :

```bash
pg_restore --host=<db-host> --port=5432 --username=<db-user> --dbname=<db-name> --password \
  --data-only --no-owner --no-acl --exit-on-error --single-transaction \
  --table=WikipediaArticle --table=CardDefinition wikicard-catalogue.dump
```

Vérifier que `WikipediaArticle` et `CardDefinition` sont vides avant cette restauration. L'archive peut aussi contenir `RarityConfig`, mais la migration initialise déjà ses sept lignes : la commande ci-dessus évite donc les doublons. Vérifier ensuite les effectifs et les raretés :

```sql
SELECT count(*) FROM "WikipediaArticle";
SELECT rarity, count(*) FROM "CardDefinition" GROUP BY rarity ORDER BY rarity;
```

Enfin démarrer l'application :

```bash
docker compose -f docker-compose.external-db.yml up -d --build redis api worker web
```

Si le catalogue de production contient déjà des cartes ou des collections de joueurs, restaurer l'archive directement échouera sur les clés uniques ; préparer une fusion par `pageId` afin de préserver les identifiants existants.

## Assets et licences

Les sons MVP sont synthétisés via Web Audio ; aucun son propriétaire n'est embarqué. Les images viennent des métadonnées de Wikipédia/Wikimedia et restent sous leurs licences respectives. Détails dans [THIRD_PARTY_ASSETS.md](THIRD_PARTY_ASSETS.md).

## Licence

Aucune licence open-source n'est implicitement accordée tant qu'un fichier `LICENSE` n'est pas ajouté par le propriétaire du repository.


## Import bulk Wikipédia FR

Après génération du fichier par `tools/frwiki-exporter` :

```bash
pnpm --filter @wikicard/api prisma:deploy
pnpm --filter @wikicard/api prisma:generate
pnpm --filter @wikicard/api wikipedia:import -- /data/frwiki-latest.wikicard.ndjson.gz
```

Ajouter `--no-cards` pour importer uniquement le catalogue d'articles. Le moteur live de recherche/hydratation reste disponible dans l'administration pour ajouter une page précise ou recalculer une carte.
