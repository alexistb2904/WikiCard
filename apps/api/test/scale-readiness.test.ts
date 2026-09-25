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
const cardRoutesUrl = new URL("../src/routes/card.routes.ts", import.meta.url);
const catalogCacheUrl = new URL("../src/services/catalog-cache.service.ts", import.meta.url);
const adminCardServiceUrl = new URL("../src/services/admin-card.service.ts", import.meta.url);
const wikipediaServiceUrl = new URL("../src/services/wikipedia.service.ts", import.meta.url);
const wikipediaDumpImportUrl = new URL("../src/services/wikipedia-dump-import.service.ts", import.meta.url);
const rarityRegradeUrl = new URL("../src/services/rarity-regrade.service.ts", import.meta.url);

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
	assert.match(cache, /LIBRARY_PAGE_CACHE_LIMITS = \[24, 40\]/);
	assert.match(cache, /inFlightLoads = new Map/);
	assert.match(cache, /Page keys are fixed per query shape/);
	assert.match(cache, /redis\.set\(lockKey, token, "EX", CACHE_LOCK_TTL_SECONDS, "NX"\)/);
	assert.match(cache, /redis\.multi\(\)\.incr\(CACHE_VERSION_KEY\)\.del\(SUMMARY_CACHE_KEY\)\.exec\(\)/);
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
