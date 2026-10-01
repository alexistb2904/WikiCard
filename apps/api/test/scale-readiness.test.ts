import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const authUrl = new URL("../src/services/auth.service.ts", import.meta.url);
const appUrl = new URL("../src/app.ts", import.meta.url);
const marketUrl = new URL("../src/services/market.service.ts", import.meta.url);
const realtimeUrl = new URL("../src/lib/realtime.ts", import.meta.url);
const packUrl = new URL("../src/services/pack.service.ts", import.meta.url);
const marketRoutesUrl = new URL("../src/routes/market.routes.ts", import.meta.url);
const demoPackServiceUrl = new URL("../src/services/demo-pack.service.ts", import.meta.url);
const publicRoutesUrl = new URL("../src/routes/public.routes.ts", import.meta.url);
const adminRoutesUrl = new URL("../src/routes/admin.routes.ts", import.meta.url);
const adminMigrationUrl = new URL("../prisma/migrations/20260925172000_admin_live_ops_indexes/migration.sql", import.meta.url);
const collectionMigrationUrl = new URL("../prisma/migrations/20260926151000_collection_loading_index/migration.sql", import.meta.url);
const prismaDeployUrl = new URL("../prisma/deploy.ts", import.meta.url);
const cardRoutesUrl = new URL("../src/routes/card.routes.ts", import.meta.url);
const catalogCacheUrl = new URL("../src/services/catalog-cache.service.ts", import.meta.url);
const adminCardServiceUrl = new URL("../src/services/admin-card.service.ts", import.meta.url);
const wikipediaServiceUrl = new URL("../src/services/wikipedia.service.ts", import.meta.url);
const wikipediaDumpImportUrl = new URL("../src/services/wikipedia-dump-import.service.ts", import.meta.url);
const rarityRegradeUrl = new URL("../src/services/rarity-regrade.service.ts", import.meta.url);
const wikipediaRoutesUrl = new URL("../src/routes/wikipedia.routes.ts", import.meta.url);
const wikipediaWorkerUrl = new URL("../src/jobs/worker.ts", import.meta.url);
const wikipediaWorkerControlUrl = new URL("../src/services/wikipedia-worker-control.service.ts", import.meta.url);
const prismaUrl = new URL("../src/lib/prisma.ts", import.meta.url);
const configUrl = new URL("../src/lib/config.ts", import.meta.url);
const gameConfigServiceUrl = new URL("../src/services/config.service.ts", import.meta.url);
const nginxUrl = new URL("../../../infra/nginx/default.conf", import.meta.url);
const nginxMainUrl = new URL("../../../infra/nginx/nginx.conf", import.meta.url);
const composeUrl = new URL("../../../docker-compose.yml", import.meta.url);
const externalComposeUrl = new URL("../../../docker-compose.external-db.yml", import.meta.url);
const redisUrl = new URL("../src/lib/redis.ts", import.meta.url);
const queuesUrl = new URL("../src/lib/queues.ts", import.meta.url);
const loadTestUrl = new URL("../../../loadtest/k6.js", import.meta.url);
const serverSaleServiceUrl = new URL("../src/services/card-server-sale.service.ts", import.meta.url);
const questServiceUrl = new URL("../src/services/quest.service.ts", import.meta.url);
const questCatalogUrl = new URL("../src/services/quest-catalog.service.ts", import.meta.url);
const collectionQuestMigrationUrl = new URL("../prisma/migrations/20260927162500_collection_rarity_stats/migration.sql", import.meta.url);

test("authenticated hot paths use redis before PostgreSQL and throttle lastSeen writes", async () => {
	const source = await readFile(authUrl, "utf8");
	assert.match(source, /SESSION_CACHE_TTL_SECONDS = 120/);
	assert.match(source, /redis\.get\(sessionCacheKey\(accessTokenHash\)\)/);
	assert.match(source, /redis\.set\(key, "1", "EX", LAST_SEEN_THROTTLE_SECONDS, "NX"\)/);
	assert.match(source, /invalidateUserSessionCache/);
	assert.match(source, /redis\.del\(sessionCacheKey\(hashToken\(access\)\)\)/);
});

test("websocket server is websocket-only and supports leaving battle rooms", async () => {
	const source = await readFile(appUrl, "utf8");
	assert.match(source, /transports: \["websocket"\]/);
	assert.doesNotMatch(source, /transports: \["websocket", "polling"\]/);
	assert.match(source, /authenticateAccessToken\(raw\)/);
	assert.match(source, /battle:leave/);
});

test("market emits differential events and settlement transitions only once", async () => {
	const source = await readFile(marketUrl, "utf8");
	assert.match(source, /market:update/);
	assert.match(source, /kind: "bid"/);
	assert.match(source, /kind: "removed"/);
	assert.match(source, /let didSettle = false/);
	assert.match(source, /if \(didSettle\) emitToMarket/);
	assert.match(source, /createNotification\(push\)/);
});

test("worker-originated realtime events bridge through redis without global socket fanout", async () => {
	const [realtime, app] = await Promise.all([readFile(realtimeUrl, "utf8"), readFile(appUrl, "utf8")]);
	assert.match(realtime, /REALTIME_REDIS_CHANNEL/);
	assert.match(realtime, /publishFallback/);
	assert.match(realtime, /io\.local\.to\(room\)\.emit/);
	assert.match(app, /subscribe\(REALTIME_REDIS_CHANNEL\)/);
	assert.match(app, /market:join/);
	assert.match(app, /market:leave/);
});

test("pack balance reads do not lock or mutate the user row", async () => {
	const source = await readFile(packUrl, "utf8");
	const start = source.indexOf("export async function getPackBalance");
	const end = source.indexOf("export async function openPack", start);
	const block = source.slice(start, end);
	assert.doesNotMatch(block, /\$transaction/);
	assert.doesNotMatch(block, /FOR UPDATE/);
	assert.doesNotMatch(block, /user\.update/);
	assert.match(block, /computePackState/);
});

test("sellable market cards are paginated in PostgreSQL and cap loaded instances", async () => {
	const source = await readFile(marketRoutesUrl, "utf8");
	assert.match(source, /COUNT\(DISTINCT "cardDefinitionId"\)/);
	assert.match(source, /LIMIT \$\{query\.limit\} OFFSET \$\{offset\}/);
	assert.match(source, /take: 20/);
	assert.doesNotMatch(source, /grouped\.sort/);
});



test("library catalogue uses bounded Redis caches and mutation-driven invalidation", async () => {
	const [cache, routes, adminCards, wikipedia, dumpImport, regrade, adminRoutes] = await Promise.all([
		readFile(catalogCacheUrl, "utf8"),
		readFile(cardRoutesUrl, "utf8"),
		readFile(adminCardServiceUrl, "utf8"),
		readFile(wikipediaServiceUrl, "utf8"),
		readFile(wikipediaDumpImportUrl, "utf8"),
		readFile(rarityRegradeUrl, "utf8"),
		readFile(adminRoutesUrl, "utf8"),
	]);
	assert.match(cache, /LIBRARY_SUMMARY_TTL_SECONDS = 7 \* 24 \* 60 \* 60/);
	assert.match(cache, /LIBRARY_PAGE_TTL_SECONDS = 30 \* 60/);
	assert.match(cache, /LIBRARY_PAGE_CACHE_MAX_PAGE = 8/);
	assert.match(cache, /LIBRARY_PAGE_CACHE_LIMITS = \[24\]/);
	assert.match(cache, /inFlightLoads = new Map/);
	assert.match(cache, /Page keys are fixed per query shape/);
	assert.match(cache, /redis\.set\(lockKey, token, "EX", CACHE_LOCK_TTL_SECONDS, "NX"\)/);
	assert.match(cache, /redis\.incr\(CACHE_VERSION_KEY\)/);
	assert.match(routes, /"\/cards\/library-summary"/);
	assert.match(routes, /getCachedLibraryPage\(cacheSegment, loadStaticPage\)/);
	assert.match(routes, /cardInstance\.groupBy/);
	assert.match(routes, /ownerId: user\.id, cardDefinitionId: \{ in: definitionIds \}/);
	assert.match(adminCards, /invalidateLibraryCache/);
	assert.match(adminRoutes, /invalidateLibraryCache/);
	assert.match(wikipedia, /invalidateLibraryCache/);
	assert.match(dumpImport, /invalidateLibraryCache/);
	assert.match(regrade, /invalidateLibraryCache/);
});


test("owned collection starts from indexed instances and avoids a duplicate relation count", async () => {
	const source = await readFile(cardRoutesUrl, "utf8");
	const start = source.indexOf('if (query.owned === "true")');
	const end = source.indexOf("// The unowned library view", start);
	assert.ok(start >= 0 && end > start);
	const owned = source.slice(start, end);
	assert.match(owned, /FROM "CardInstance" instance/);
	assert.match(owned, /instance\."ownerId" = \$\{user\.id\}::uuid/);
	assert.match(owned, /instance\."recycledAt" IS NULL/);
	assert.match(owned, /GROUP BY instance\."cardDefinitionId"/);
	assert.match(owned, /COUNT\(\*\) OVER\(\)::bigint AS "total"/);
	assert.match(owned, /LIMIT \$\{query\.limit\}/);
	assert.match(owned, /OFFSET \$\{offset\}/);
	assert.doesNotMatch(owned, /cardDefinition\.count/);
	assert.doesNotMatch(owned, /instances:\s*\{\s*some:/);
	assert.match(owned, /viewerId: user\.id/);
});

test("permanent collection quests use O(1) materialized counters instead of rescanning CardInstance", async () => {
	const [service, catalog, migration, deploy] = await Promise.all([
		readFile(questServiceUrl, "utf8"),
		readFile(questCatalogUrl, "utf8"),
		readFile(collectionQuestMigrationUrl, "utf8"),
		readFile(prismaDeployUrl, "utf8"),
	]);
	const syncStart = service.indexOf("export async function synchronizeCollectionQuests");
	const syncEnd = service.indexOf("export async function recordGameEvent", syncStart);
	assert.ok(syncStart >= 0 && syncEnd > syncStart);
	const sync = service.slice(syncStart, syncEnd);
	assert.match(sync, /userCollectionRarityStat\.findMany/);
	assert.match(sync, /questProgress\.findMany/);
	assert.doesNotMatch(sync, /COUNT\(DISTINCT/);
	assert.doesNotMatch(sync, /JOIN "CardDefinition"/);
	assert.doesNotMatch(sync, /cardInstance\./);
	assert.match(service, /type CollectionQuestMetadata =/);
	assert.match(service, /\| \{ scope: "RARITY"; rarity: Rarity \}/);
	assert.doesNotMatch(sync, /metadata\.rarity \?\? ""/);
	assert.match(catalog, /getLibrarySummary\(\)/);
	assert.doesNotMatch(catalog, /cardDefinition\.groupBy/);
	assert.match(migration, /CREATE TABLE "UserCardDefinitionStat"/);
	assert.match(migration, /CREATE TABLE "UserCollectionRarityStat"/);
	assert.match(migration, /UserCardDefinitionStat_cardDefinitionId_userId_idx/);
	assert.match(migration, /CardInstance_collection_stat_insert/);
	assert.match(migration, /CardInstance_collection_stat_update/);
	assert.match(migration, /^BEGIN;/);
	assert.match(migration, /LOCK TABLE "CardInstance" IN SHARE ROW EXCLUSIVE MODE/);
	assert.match(migration, /LOCK TABLE "CardDefinition" IN SHARE ROW EXCLUSIVE MODE/);
	assert.match(migration, /CardInstance_collection_stat_delete/);
	assert.match(migration, /CardDefinition_collection_stat_delete/);
	assert.match(migration, /BEFORE DELETE ON "CardDefinition"/);
	assert.match(migration, /ON CONFLICT \("userId", "cardDefinitionId"\) DO UPDATE/);
	assert.match(migration, /CREATE OR REPLACE FUNCTION "wikicard_reclassify_card_definition_collection_stats"\(\)[\s\S]*LANGUAGE plpgsql\s+AS \$\$/);
	assert.doesNotMatch(migration, /LANGUAGE plpgsql\s+AS \$\s*\n/);
	assert.match(migration, /END;\s*\$\$;\s*\n\s*CREATE TRIGGER "CardDefinition_collection_stat_reclassify"/);
	assert.match(migration, /COMMIT;/);
	assert.match(deploy, /RECOVERABLE_TRANSACTIONAL_MIGRATIONS/);
	assert.match(deploy, /20260927162500_collection_rarity_stats/);
	assert.match(deploy, /recoverTransactionalMigration/);
	assert.match(deploy, /migrate", "resolve", "--rolled-back"/);
});

test("server-sale collection polling is backed by the shared Redis game-config cache", async () => {
	const source = await readFile(serverSaleServiceUrl, "utf8");
	assert.match(source, /getRuntimeGameConfig/);
	const stateStart = source.indexOf("export async function getServerSaleState");
	const previewStart = source.indexOf("export async function getServerSalePreview", stateStart);
	const sellStart = source.indexOf("export async function sellCardToServer", previewStart);
	assert.ok(stateStart >= 0 && previewStart > stateStart && sellStart > previewStart);
	const stateAndPreview = source.slice(stateStart, sellStart);
	assert.match(stateAndPreview, /config\.serverCardSaleEnabled/);
	assert.match(stateAndPreview, /config\.serverCardSaleDiscountPercent/);
	assert.doesNotMatch(stateAndPreview, /gameConfig\.findUnique/);
	const transactionalSale = source.slice(sellStart);
	assert.match(transactionalSale, /saleEnabled\(tx\)/);
	assert.match(transactionalSale, /saleDiscountPercent\(tx\)/);
});

test("Wikipedia workers expose a global audited pause and resume control", async () => {
	const [routes, worker, control, wikipedia] = await Promise.all([
		readFile(wikipediaRoutesUrl, "utf8"),
		readFile(wikipediaWorkerUrl, "utf8"),
		readFile(wikipediaWorkerControlUrl, "utf8"),
		readFile(wikipediaServiceUrl, "utf8"),
	]);
	assert.match(routes, /"\/admin\/wikipedia\/workers\/pause"/);
	assert.match(routes, /"\/admin\/wikipedia\/workers\/resume"/);
	assert.match(routes, /await queue\.pause\(\)/);
	assert.match(routes, /await queue\.resume\(\)/);
	assert.match(routes, /WIKIPEDIA_WORKERS_PAUSE/);
	assert.match(routes, /WIKIPEDIA_WORKERS_RESUME/);
	assert.match(control, /wikicard:wikipedia:workers:paused/);
	assert.match(worker, /areWikipediaWorkersPaused\(\)/);
	assert.match(worker, /wikipediaService\.hydrate\(String\(job\.data\.title\), wikipediaWorkersShouldContinue\)/);
	assert.match(wikipedia, /async hydrate\(title: string, shouldContinue\?: \(\) => Promise<boolean>\)/);
	assert.match(wikipedia, /fallbackUnlessCancelled/);
});

test("10k readiness keeps API upstreams warm and Redis safe for BullMQ", async () => {
	const [nginx, nginxMain, compose, externalCompose] = await Promise.all([
		readFile(nginxUrl, "utf8"),
		readFile(nginxMainUrl, "utf8"),
		readFile(composeUrl, "utf8"),
		readFile(externalComposeUrl, "utf8"),
	]);
	assert.match(nginxMain, /worker_processes auto/);
	assert.match(nginxMain, /worker_rlimit_nofile 65535/);
	assert.match(nginxMain, /worker_connections 32768/);
	assert.match(nginxMain, /keepalive_requests 10000/);
	assert.match(nginx, /upstream wikicard_api/);
	assert.match(nginx, /zone wikicard_api 64k/);
	assert.match(nginx, /resolver 127\.0\.0\.11 valid=10s ipv6=off/);
	assert.match(nginx, /server wikicard-api-internal:3001 resolve/);
	assert.doesNotMatch(nginx, /server api:3001 resolve/);
	assert.match(nginx, /keepalive 128/);
	assert.match(nginx, /keepalive_requests 10000/);
	assert.match(nginx, /location \/api\/[\s\S]*?proxy_set_header Connection ""/);
	assert.match(compose, /api:[\s\S]*?expose: \["3001"\]/);
	assert.doesNotMatch(compose, /ports: \["3001:3001"\]/);
	for (const source of [compose, externalCompose]) {
		assert.match(source, /api:[\s\S]*?networks:\s*default:\s*aliases:\s*- wikicard-api-internal/);
		assert.match(source, /web:[\s\S]*?networks:\s*default:/);
		const workerService = source.split(/\n  worker:\s*\n/)[1]?.split(/\n  web:\s*\n/)[0] ?? String();
		assert.match(workerService, /healthcheck:\s*disable:\s*true/);
		assert.match(source, /api:[\s\S]*?nofile:[\s\S]*?soft: 65535[\s\S]*?hard: 65535/);
		assert.match(source, /web:[\s\S]*?nofile:[\s\S]*?soft: 65535[\s\S]*?hard: 65535/);
		assert.match(source, /--appendfsync", "everysec"/);
		assert.match(source, /--maxmemory-policy", "noeviction"/);
		assert.match(source, /--tcp-keepalive", "60"/);
	}
});

test("load test exercises the real owned collection hot path and can scale to 10k VUs", async () => {
	const source = await readFile(loadTestUrl, "utf8");
	assert.match(source, /BROWSE_VUS/);
	assert.match(source, /SESSIONS_FILE/);
	assert.match(source, /USERS_FILE/);
	assert.match(source, /SharedArray/);
	assert.match(source, /\(__VU - 1\) % sessionPool\.length/);
	assert.match(source, /\(__VU - 1\) % userPool\.length/);
	assert.match(source, /\/cards\?owned=true&page=1&limit=24&sort=rarity&direction=desc/);
	assert.match(source, /endpoint: "collection"/);
	assert.doesNotMatch(source, /endpoint: "collection"[\s\S]{0,400}\/collection\/instances/);
});

test("HTTP queue producers connect before use while workers keep retrying Redis", async () => {
	const [redisSource, queues, app] = await Promise.all([readFile(redisUrl, "utf8"), readFile(queuesUrl, "utf8"), readFile(appUrl, "utf8")]);
	assert.match(redisSource, /queueConnection = new Redis/);
	assert.match(redisSource, /queueConnection[\s\S]*?maxRetriesPerRequest: 2/);
	assert.match(redisSource, /queueConnection[\s\S]*?enableOfflineQueue: true/);
	assert.match(redisSource, /bullConnection[\s\S]*?maxRetriesPerRequest: null/);
	assert.match(app, /if \(queueConnection\.status === "wait"\) await queueConnection\.connect\(\)/);
	assert.match(queues, /queueConnection/);
	assert.match(queues, /skipWaitingForReady: false/);
	assert.doesNotMatch(queues, /skipWaitingForReady: true/);
	assert.doesNotMatch(queues, /bullConnection/);
});

test("admin overview stays independent from BullMQ health", async () => {
	const source = await readFile(adminRoutesUrl, "utf8");
	const dashboardStart = source.indexOf('app.get("/admin/dashboard"');
	const usersStart = source.indexOf('app.get("/admin/users"', dashboardStart);
	assert.ok(dashboardStart >= 0 && usersStart > dashboardStart);
	const dashboard = source.slice(dashboardStart, usersStart);
	assert.doesNotMatch(dashboard, /getJobCounts/);
	assert.doesNotMatch(dashboard, /getWikipediaQueue|getAuctionQueue|getMaintenanceQueue/);
});

test("admin game settings validate supported runtime overrides and keep Arena deck size fixed", async () => {
	const [service, routes] = await Promise.all([readFile(gameConfigServiceUrl, "utf8"), readFile(adminRoutesUrl, "utf8")]);
	assert.match(service, /CONFIG_CACHE_KEY = "game:config:v3"/);
	assert.match(service, /parseEditableGameConfigValue/);
	assert.doesNotMatch(service, /\.\.\.overrides,/);
	assert.match(service, /battleDeckSize: DEFAULT_GAME_CONFIG\.battleDeckSize/);
	for (const key of ["cardsPerPack", "pityThreshold", "pityMinimumRarity", "auctionAntiSnipeWindowSeconds", "auctionAntiSnipeExtensionSeconds"]) {
		assert.match(service, new RegExp(key));
	}
	assert.match(routes, /parseEditableGameConfigValue\(key, body\.value\)/);
	assert.match(routes, /"\/admin\/settings\/server-card-sale"/);
	assert.match(routes, /SERVER_CARD_SALE_CONFIG_UPDATE/);
	assert.match(routes, /prisma\.\$transaction/);
	assert.match(routes, /getBattleQueue\(\)/);
	assert.match(routes, /"battle-arena"/);
});

test("PostgreSQL pool is bounded for horizontal API scaling", async () => {
	const [prisma, config] = await Promise.all([readFile(prismaUrl, "utf8"), readFile(configUrl, "utf8")]);
	assert.match(config, /DATABASE_POOL_MAX/);
	assert.match(config, /DATABASE_POOL_TIMEOUT_MS/);
	assert.match(config, /DATABASE_POOL_IDLE_MS/);
	assert.match(prisma, /max: env\.DATABASE_POOL_MAX/);
	assert.match(prisma, /connectionTimeoutMillis: env\.DATABASE_POOL_TIMEOUT_MS/);
	assert.match(prisma, /idleTimeoutMillis: env\.DATABASE_POOL_IDLE_MS/);
});

test("public demo pack uses five cards, stays read-only and can be rerolled by admins", async () => {
	const [service, routes, adminRoutes] = await Promise.all([
		readFile(demoPackServiceUrl, "utf8"),
		readFile(publicRoutesUrl, "utf8"),
		readFile(adminRoutesUrl, "utf8"),
	]);
	assert.match(routes, /"\/public\/demo-pack"/);
	assert.match(routes, /rateLimit:\s*\{\s*max:\s*30,\s*timeWindow:\s*"1 minute"/);
	assert.match(routes, /z\.object\(\{\}\)\.strict\(\)\.parse/);
	assert.match(service, /DEMO_CARD_COUNT = 5/);
	assert.match(service, /CACHE_PREFIX = "wikicard:public:demo-pack:v2"/);
	assert.match(service, /Math\.floor\(timestamp \/ HOUR_MS\)/);
	assert.match(service, /redis\.set\(guardKey, token, "EX", LOCK_TTL_SECONDS, "NX"\)/);
	assert.match(service, /export async function resetPublicDemoPack/);
	assert.match(service, /rarity: "MYTHIC"/);
	assert.match(service, /selectionKey: \{ gte: target \}/);
	assert.match(service, /selectionKey: \{ lt: target \}/);
	assert.match(service, /parsed\.protocol === "https:" \|\| parsed\.protocol === "http:"/);
	assert.match(adminRoutes, /"\/admin\/demo-pack\/reset"/);
	assert.match(adminRoutes, /DEMO_PACK_RESET/);
	assert.doesNotMatch(service, /ORDER BY random\(\)/i);
	assert.doesNotMatch(service, /cardInstance\.(?:create|update|delete)/);
	assert.doesNotMatch(service, /wallet\.(?:create|update|delete)/);
	assert.doesNotMatch(service, /wikipediaArticleId/);
	assert.doesNotMatch(service, /description:\s*card\.article\.description/);
});

test("admin live ops keeps economy, auction and battle reads bounded", async () => {
	const source = await readFile(adminRoutesUrl, "utf8");
	const economyStart = source.indexOf('app.get("/admin/economy"');
	const auctionStart = source.indexOf('app.get("/admin/auctions"', economyStart);
	const guildStart = source.indexOf('app.get("/admin/guilds"', auctionStart);
	const battleStart = source.indexOf('app.get("/admin/battles"', guildStart);
	const battleDetailStart = source.indexOf('app.get("/admin/battles/:id"', battleStart);

	assert.ok(economyStart >= 0 && auctionStart > economyStart && guildStart > auctionStart && battleStart > guildStart && battleDetailStart > battleStart);

	const economy = source.slice(economyStart, auctionStart);
	const auctions = source.slice(auctionStart, guildStart);
	const battles = source.slice(battleStart, battleDetailStart);

	assert.match(economy, /walletTransaction\.aggregate/);
	assert.match(economy, /walletTransaction\.groupBy/);
	assert.match(economy, /take: query\.limit/);
	assert.doesNotMatch(economy, /walletTransaction\.findMany\(\{[\s\S]*?\}\)\s*\.filter/);

	assert.match(auctions, /take: query\.limit \+ 1/);
	assert.match(auctions, /hasMore/);
	assert.doesNotMatch(auctions, /prisma\.auction\.count\(\{ where \}\)/);

	assert.match(battles, /take: query\.limit \+ 1/);
	assert.match(battles, /hasMore/);
	assert.doesNotMatch(battles, /turns:\s*\{/);
	assert.doesNotMatch(battles, /prisma\.battle\.count\(\{ where \}\)/);
});

test("admin live ops keeps intervention paths transactional and auditable", async () => {
	const source = await readFile(adminRoutesUrl, "utf8");
	const battleCancelStart = source.indexOf('app.post("/admin/battles/:id/cancel"');
	const auctionCancelStart = source.indexOf('app.post("/admin/auctions/:id/cancel"', battleCancelStart);
	const auctionSettleStart = source.indexOf('app.post("/admin/auctions/:id/settle"', auctionCancelStart);
	const jobsStart = source.indexOf('app.get("/admin/jobs"', auctionSettleStart);

	assert.ok(battleCancelStart >= 0 && auctionCancelStart > battleCancelStart && auctionSettleStart > auctionCancelStart && jobsStart > auctionSettleStart);

	const battleCancel = source.slice(battleCancelStart, auctionCancelStart);
	const auctionSettle = source.slice(auctionSettleStart, jobsStart);

	assert.match(battleCancel, /FOR UPDATE/);
	assert.match(battleCancel, /BATTLE_CANCEL/);
	assert.match(battleCancel, /redis\.del\(turnKey/);
	assert.match(battleCancel, /Promise\.allSettled/);
	assert.match(battleCancel, /emitToBattle/);

	assert.match(auctionSettle, /before\.status !== "ACTIVE"/);
	assert.match(auctionSettle, /before\.endsAt > new Date\(\)/);
	assert.match(auctionSettle, /settleAuction\(id\)/);
	assert.match(auctionSettle, /AUCTION_SETTLE_MANUAL/);
});

test("admin live ops indexes are deploy-safe for live PostgreSQL traffic", async () => {
	const migration = await readFile(adminMigrationUrl, "utf8");
	assert.match(migration, /CREATE INDEX CONCURRENTLY IF NOT EXISTS "WalletTransaction_createdAt_type_idx"/);
	assert.match(migration, /CREATE INDEX CONCURRENTLY IF NOT EXISTS "Auction_createdAt_idx"/);
	assert.match(migration, /CREATE INDEX CONCURRENTLY IF NOT EXISTS "Auction_status_createdAt_idx"/);
	assert.match(migration, /CREATE INDEX CONCURRENTLY IF NOT EXISTS "Auction_status_settledAt_idx"/);
	assert.match(migration, /CREATE INDEX CONCURRENTLY IF NOT EXISTS "AuctionBid_auctionId_createdAt_idx"/);
	assert.match(migration, /CREATE INDEX CONCURRENTLY IF NOT EXISTS "AuctionBid_createdAt_idx"/);
	assert.match(migration, /CREATE INDEX CONCURRENTLY IF NOT EXISTS "Battle_createdAt_idx"/);
	assert.match(migration, /CREATE INDEX CONCURRENTLY IF NOT EXISTS "Battle_status_createdAt_idx"/);
	assert.match(migration, /DROP INDEX CONCURRENTLY IF EXISTS "Battle_status_idx"/);
});


test("production deploy recovers all known concurrent index migrations without rewriting migration history", async () => {
	const [source, collectionMigration] = await Promise.all([readFile(prismaDeployUrl, "utf8"), readFile(collectionMigrationUrl, "utf8")]);
	assert.match(source, /CONCURRENT_INDEX_MIGRATIONS/);
	assert.match(source, /"20260925172000_admin_live_ops_indexes"/);
	assert.match(source, /"20260926151000_collection_loading_index"/);
	assert.match(source, /runPrisma\(\["migrate", "deploy"\]\)/);
	assert.match(source, /unresolvedConcurrentMigration/);
	assert.match(source, /"migrate", "resolve", "--rolled-back", migration/);
	assert.match(source, /applyConcurrentIndexesOutsideTransaction/);
	assert.match(source, /\^\(\?:CREATE\|DROP\) INDEX CONCURRENTLY/);
	assert.match(source, /"migrate", "resolve", "--applied", migration/);
	assert.match(collectionMigration, /CREATE INDEX CONCURRENTLY IF NOT EXISTS "CardInstance_ownerId_recycledAt_cardDefinitionId_idx"/);
	assert.doesNotMatch(collectionMigration, /\\n/);
});

test("admin auction dispute inspector bounds bid history and supports exact identifiers", async () => {
	const source = await readFile(adminRoutesUrl, "utf8");
	const auctionListStart = source.indexOf('app.get("/admin/auctions"');
	const auctionDetailStart = source.indexOf('app.get("/admin/auctions/:id"', auctionListStart);
	const guildStart = source.indexOf('app.get("/admin/guilds"', auctionDetailStart);
	const battleStart = source.indexOf('app.get("/admin/battles"', guildStart);
	const battleDetailStart = source.indexOf('app.get("/admin/battles/:id"', battleStart);

	assert.ok(auctionListStart >= 0 && auctionDetailStart > auctionListStart && guildStart > auctionDetailStart);
	assert.ok(battleStart > guildStart && battleDetailStart > battleStart);

	const auctionList = source.slice(auctionListStart, auctionDetailStart);
	const auctionDetail = source.slice(auctionDetailStart, guildStart);
	const battleList = source.slice(battleStart, battleDetailStart);

	assert.match(auctionList, /z\.string\(\)\.uuid\(\)\.safeParse\(q\)/);
	assert.match(auctionList, /qId[\s\S]*?\? \{ id: qId \}/);
	assert.match(auctionDetail, /orderBy: \{ createdAt: "desc" \}/);
	assert.match(auctionDetail, /take: 100/);
	assert.match(auctionDetail, /bidsTruncated/);

	assert.match(battleList, /z\.string\(\)\.uuid\(\)\.safeParse\(q\)/);
	assert.match(battleList, /qId[\s\S]*?\? \{ id: qId \}/);
});
