# Architecture WikiCard

## Principes

WikiCard sépare quatre responsabilités : interface de jeu, API autoritaire, traitements asynchrones et stockage durable. L'API Fastify est stateless ; PostgreSQL est la source de vérité ; Redis sert uniquement aux données recréables/éphémères et à la coordination.

```text
Browser -> Nginx -> Web React
                -> API Fastify ---- PostgreSQL
                       |   |
                       |   +---- Redis / Socket.IO adapter
                       +-------- BullMQ -> Worker -> Wikimedia APIs
```

## Cohérence et concurrence

Les chemins économiques utilisent des transactions PostgreSQL et des verrous de lignes (`FOR UPDATE`) sur les entités de contention : wallet, utilisateur lors de l'ouverture d'un pack, enchère lors d'un bid/settlement et bataille lors de la résolution d'un tour. Les mutations rejouables possèdent des `idempotencyKey` uniques.

Redis peut fournir un verrou court pour éviter le travail en double, mais la correction finale ne dépend jamais d'un lock Redis seul : les contraintes et transactions PostgreSQL restent l'autorité.

## Wikipédia

Le catalogue utilise exclusivement le namespace principal de `fr.wikipedia.org`, hors redirects. Un article passe par deux états : catalogué puis hydraté. Le catalogue peut donc approcher progressivement l'ensemble du Wikipédia FR sans effectuer des millions de requêtes lourdes immédiatement.

Une hydratation collecte les métadonnées MediaWiki, pageviews, backlinks, références, première révision et sitelinks Wikidata. Ces signaux alimentent les moteurs de rareté et de stats, puis sont persistés. Les pages de jeu lisent uniquement PostgreSQL/cache.

## Scalabilité

- API : N instances derrière load balancer.
- WebSocket : adapter Socket.IO Redis pour diffuser entre instances.
- Worker : N processus avec concurrence BullMQ et limite Wikimedia.
- Catalogue : jobs paginés et reprenables via cursor `apcontinue`.
- Collection : pagination côté serveur ; les vues UI utilisent chargement paresseux.
- Leaderboards : PostgreSQL durable, Redis prêt pour sorted sets matérialisés.
- Card selection : `selectionKey` indexée par rareté évite `ORDER BY random()` sur des millions de lignes.

## Observabilité

Fastify génère un request ID, les logs sont structurés et les cookies/tokens sont redacted. `/health` vérifie le processus ; `/ready` vérifie PostgreSQL et Redis. Les jobs disposent de leur ID BullMQ. L'architecture est prête pour OpenTelemetry/Sentry sans modifier les moteurs métier.
