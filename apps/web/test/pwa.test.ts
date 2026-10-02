import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const manifestUrl = new URL("../public/manifest.webmanifest", import.meta.url);
const workerUrl = new URL("../public/sw.js", import.meta.url);
const mainUrl = new URL("../src/main.tsx", import.meta.url);
const profileUrl = new URL("../src/pages/ProfilePage.tsx", import.meta.url);
const collectionUrl = new URL("../src/pages/CollectionPage.tsx", import.meta.url);
const routerUrl = new URL("../src/router.tsx", import.meta.url);
const shellUrl = new URL("../src/components/AppShell.tsx", import.meta.url);
const nginxUrl = new URL("../../../infra/nginx/default.conf", import.meta.url);
const indexUrl = new URL("../index.html", import.meta.url);
const pwaUrl = new URL("../src/lib/pwa.ts", import.meta.url);
const bannerUrl = new URL("../src/components/PwaBanner.tsx", import.meta.url);
const bannerCssUrl = new URL("../src/styles/shell.css", import.meta.url);
const marketUrl = new URL("../src/pages/MarketPage.tsx", import.meta.url);
const battleUrl = new URL("../src/pages/BattlePage.tsx", import.meta.url);

test("manifest exposes WikiCard as an installable standalone PWA", async () => {
	const manifest = JSON.parse(await readFile(manifestUrl, "utf8"));
	assert.equal(manifest.short_name, "WikiCard");
	assert.equal(manifest.display, "standalone");
	assert.equal(manifest.start_url, "/play");
	assert.ok(manifest.icons.some((icon: { sizes?: string }) => icon.sizes === "192x192"));
	assert.ok(manifest.icons.some((icon: { sizes?: string }) => icon.sizes === "512x512"));
	assert.ok(manifest.shortcuts.some((shortcut: { url?: string }) => shortcut.url === "/collection"));
});

test("service worker keeps private offline data limited to owned collection requests", async () => {
	const worker = await readFile(workerUrl, "utf8");
	assert.match(worker, /url\.pathname === "\/api\/cards"/);
	assert.match(worker, /url\.searchParams\.get\("owned"\) === "true"/);
	assert.match(worker, /privateCacheName\(userId\)/);
	assert.match(worker, /\/api\/auth\/logout/);
	assert.match(worker, /clearActiveUser\(true\)/);
	assert.doesNotMatch(worker, /\/api\/(?:market|battle|guilds|friends)/);
	assert.match(worker, /url\.pathname\.startsWith\("\/api\/"\)[\s\S]*?cache: "no-store"/);
});

test("collection reuses the cards response identity instead of loading /me just for offline cache ownership", async () => {
	const collection = await readFile(collectionUrl, "utf8");
	assert.match(collection, /viewerId: string/);
	assert.match(collection, /query\.data\.viewerId/);
	assert.match(collection, /refetchInterval: 60_000/);
	assert.doesNotMatch(collection, /api<\{ id: string \}>\("\/me"\)/);
});

test("collection offline caching reuses the loaded payload instead of fetching the API twice", async () => {
	const [collection, pwa, worker] = await Promise.all([readFile(collectionUrl, "utf8"), readFile(pwaUrl, "utf8"), readFile(workerUrl, "utf8")]);
	assert.match(collection, /cacheCollectionForOffline\([^\n]+query\.data\)/);
	assert.match(pwa, /payload,/);

	const snapshotStart = worker.indexOf("async function cacheCollectionSnapshot");
	const snapshotEnd = worker.indexOf("async function collectionDataStrategy");
	assert.ok(snapshotStart >= 0 && snapshotEnd > snapshotStart);
	const snapshotSource = worker.slice(snapshotStart, snapshotEnd);
	assert.match(snapshotSource, /new Response\(JSON\.stringify\(payload\)/);
	assert.doesNotMatch(snapshotSource, /\bfetch\(/);
});

test("collection images use the cache before touching the network", async () => {
	const worker = await readFile(workerUrl, "utf8");
	const strategyStart = worker.indexOf("async function collectionImageStrategy");
	const strategyEnd = worker.indexOf('self.addEventListener("install"');
	assert.ok(strategyStart >= 0 && strategyEnd > strategyStart);
	const strategySource = worker.slice(strategyStart, strategyEnd);
	const cacheHit = strategySource.indexOf("if (cached) return cached;");
	const networkFetch = strategySource.indexOf("const response = await fetch(request);");
	assert.ok(cacheHit >= 0 && networkFetch > cacheHit);
});
test("PWA registration exposes a minimal dismissible install banner", async () => {
	const [main, profile, shell, banner] = await Promise.all([readFile(mainUrl, "utf8"), readFile(profileUrl, "utf8"), readFile(shellUrl, "utf8"), readFile(bannerUrl, "utf8")]);
	assert.match(main, /registerWikiCardPwa\(\)/);
	assert.match(profile, /Installer WikiCard/);
	assert.match(profile, /promptPwaInstall\(\)/);
	assert.match(shell, /<PwaBanner \/>/);
	assert.match(banner, /DISMISS_FOR_MS = 2 \* 24 \* 60 \* 60 \* 1000/);
	assert.match(banner, /localStorage\.setItem\(dismissalKey\(kind\), String\(Date\.now\(\)\)\)/);
	assert.match(banner, /Date\.now\(\) - dismissedAt < DISMISS_FOR_MS/);
	assert.match(banner, /pwa-banner:\$\{kind\}:v2/);
	assert.match(banner, /pwa-banner-close/);
	assert.match(banner, /promptPwaInstall\(\)/);
});

test("PWA push notifications subscribe through the API and work while the app is closed", async () => {
	const [pwa, worker, profile, banner] = await Promise.all([readFile(pwaUrl, "utf8"), readFile(workerUrl, "utf8"), readFile(profileUrl, "utf8"), readFile(bannerUrl, "utf8")]);
	assert.match(pwa, /Notification\.requestPermission\(\)/);
	assert.match(pwa, /pushManager\.subscribe/);
	assert.match(pwa, /\/push\/config/);
	assert.match(pwa, /\/push\/subscriptions/);
	assert.match(worker, /addEventListener\("push"/);
	assert.match(worker, /showNotification/);
	assert.match(worker, /addEventListener\("notificationclick"/);
	assert.match(worker, /openWindow/);
	assert.match(profile, /Notifications WikiCard activées/);
	assert.match(profile, /disablePushNotifications/);
	assert.match(banner, /Défis, échanges et enchères, même app fermée/);
});

test("auction listings and duel challenges request push permission from the user action", async () => {
	const [pwa, market, battle] = await Promise.all([readFile(pwaUrl, "utf8"), readFile(marketUrl, "utf8"), readFile(battleUrl, "utf8")]);
	assert.match(pwa, /requestPushNotificationsFromGameplayAction/);
	assert.match(pwa, /Notification\.permission === "default"[\s\S]*enablePushNotifications\(\)/);
	assert.match(market, /requestPushNotificationsFromGameplayAction\(\)[\s\S]*create\.mutate/);
	assert.match(battle, /requestPushNotificationsFromGameplayAction\(\)[\s\S]*challenge\.mutate/);
});

test("PWA banner follows the WikiCard arcade theme", async () => {
	const [banner, css] = await Promise.all([readFile(bannerUrl, "utf8"), readFile(bannerCssUrl, "utf8")]);
	assert.match(banner, /data-kind=\{kind\}/);
	assert.match(css, /--pwa-accent: var\(--arcade-gold/);
	assert.match(css, /var\(--arcade-surface-2/);
	assert.match(css, /var\(--arcade-cream/);
	assert.match(css, /data-kind="push"[\s\S]*var\(--arcade-mint/);
	assert.match(css, /var\(--arcade-depth-soft/);
});

test("Samsung Internet uses the same installable PWA flow", async () => {
	const [profile, index, pwa] = await Promise.all([readFile(profileUrl, "utf8"), readFile(indexUrl, "utf8"), readFile(new URL("../src/lib/pwa.ts", import.meta.url), "utf8")]);
	assert.doesNotMatch(pwa, /SamsungBrowser|samsung-browser|isSamsungInternet/);
	assert.doesNotMatch(profile, /Ouvrez WikiCard dans Chrome|Installer quand même/);
	assert.match(index, /<link rel="manifest" href="\/manifest\.webmanifest" \/>/);
});

test("manifest stays conservative for Android PWA wrappers", async () => {
	const manifest = JSON.parse(await readFile(manifestUrl, "utf8"));
	assert.equal(manifest.display, "standalone");
	assert.equal(manifest.display_override, undefined);
	assert.ok(manifest.icons.every((icon: { purpose?: string }) => icon.purpose === "any maskable"));
});

test("authenticated shell avoids navigation and focus thundering-herd refetches", async () => {
	const [router, shell] = await Promise.all([readFile(routerUrl, "utf8"), readFile(shellUrl, "utf8")]);
	assert.match(router, /BACKGROUND_RESYNC_MS/);
	assert.doesNotMatch(router, /staleTime: 30_000/);
	assert.match(shell, /staleTime: BACKGROUND_RESYNC_MS/);
	assert.match(shell, /refetchOnWindowFocus: false/);
	assert.match(shell, /refetchInterval: BACKGROUND_RESYNC_MS/);
});

test("offline navigation and data access are constrained to the collection", async () => {
	const [collection, router, shell] = await Promise.all([readFile(collectionUrl, "utf8"), readFile(routerUrl, "utf8"), readFile(shellUrl, "utf8")]);
	assert.match(collection, /networkMode: library \? "online" : "always"/);
	assert.match(collection, /cacheCollectionForOffline/);
	assert.match(router, /!navigator\.onLine && location\.pathname === "\/collection"/);
	assert.match(shell, /!navigator\.onLine && pathname !== "\/collection"/);
});

test("nginx never pins a stale service worker", async () => {
	const nginx = await readFile(nginxUrl, "utf8");
	assert.match(nginx, /location = \/sw\.js/);
	assert.match(nginx, /Cache-Control "no-cache, no-store, must-revalidate"/);
	assert.match(nginx, /Service-Worker-Allowed "\/"/);
});
