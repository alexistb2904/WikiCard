const VERSION = "2026-09-25-1";
const CACHE_PREFIX = "wikicard-pwa-";
const SHELL_CACHE = `${CACHE_PREFIX}shell-${VERSION}`;
const MEDIA_CACHE = `${CACHE_PREFIX}collection-media-${VERSION}`;
const META_CACHE = `${CACHE_PREFIX}meta-${VERSION}`;
const PRIVATE_CACHE_PREFIX = `${CACHE_PREFIX}collection-user-`;
const ACTIVE_USER_KEY = "/__wikicard_pwa_active_user__";

function privateCacheName(userId) {
	return `${PRIVATE_CACHE_PREFIX}${encodeURIComponent(userId)}-${VERSION}`;
}

async function setActiveUser(userId) {
	const cache = await caches.open(META_CACHE);
	if (!userId) {
		await cache.delete(ACTIVE_USER_KEY);
		return;
	}
	await cache.put(ACTIVE_USER_KEY, new Response(userId, { headers: { "content-type": "text/plain;charset=UTF-8" } }));
}

async function getActiveUser() {
	const response = await (await caches.open(META_CACHE)).match(ACTIVE_USER_KEY);
	return response ? response.text() : null;
}

async function clearActiveUser(purgePrivateCache) {
	const userId = await getActiveUser();
	await setActiveUser(null);
	if (purgePrivateCache && userId) await caches.delete(privateCacheName(userId));
}

function cacheableResponse(response) {
	return response.ok || response.type === "opaque";
}

async function trimCache(cacheName, maxEntries) {
	const cache = await caches.open(cacheName);
	const keys = await cache.keys();
	const overflow = keys.length - maxEntries;
	if (overflow > 0) await Promise.all(keys.slice(0, overflow).map((request) => cache.delete(request)));
}

async function cacheRequest(cache, request) {
	try {
		const response = await fetch(request, { cache: "reload" });
		if (cacheableResponse(response)) await cache.put(request, response.clone());
	} catch {
		// Best-effort precache: one missing asset must not prevent the service worker from installing.
	}
}

async function precacheCollectionShell(extraResources = []) {
	const cache = await caches.open(SHELL_CACHE);
	try {
		const response = await fetch("/collection", { cache: "reload" });
		if (response.ok) {
			await cache.put("/collection", response.clone());
			const html = await response.text();
			const assets = [];
			const matcher = /(?:src|href)=["']([^"']+)["']/g;
			for (const match of html.matchAll(matcher)) {
				try {
					const url = new URL(match[1], self.location.origin);
					if (url.origin === self.location.origin && url.pathname.startsWith("/assets/")) assets.push(url.href);
				} catch {
					// Ignore malformed markup URLs.
				}
			}
			await Promise.allSettled(assets.map((url) => cacheRequest(cache, url)));
		}
	} catch {
		// Offline during installation is acceptable when an older shell is already cached.
	}

	const staticFiles = ["/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png"];
	await Promise.allSettled(staticFiles.map((url) => cacheRequest(cache, url)));

	const safeResources = extraResources
		.slice(0, 80)
		.map((value) => {
			try {
				return new URL(value, self.location.origin);
			} catch {
				return null;
			}
		})
		.filter((url) => url && url.origin === self.location.origin && url.pathname.startsWith("/assets/"));
	await Promise.allSettled(safeResources.map((url) => cacheRequest(cache, url.href)));
}

async function cacheCollectionApi(apiUrl, userId) {
	if (!userId) return;
	let url;
	try {
		url = new URL(apiUrl, self.location.origin);
	} catch {
		return;
	}
	if (url.origin !== self.location.origin || url.pathname !== "/api/cards" || url.searchParams.get("owned") !== "true") return;
	await setActiveUser(userId);
	try {
		const request = new Request(url.href, { credentials: "include" });
		const response = await fetch(request, { cache: "no-store" });
		if (response.ok) {
			const cacheName = privateCacheName(userId);
			await (await caches.open(cacheName)).put(request, response.clone());
			await trimCache(cacheName, 80);
		}
	} catch {
		// The live page already has the data; this refresh is only to prepare offline access.
	}
}

async function collectionDataStrategy(request) {
	const userId = await getActiveUser();
	try {
		const response = await fetch(request, { cache: "no-store" });
		if (response.ok && userId) {
			const cacheName = privateCacheName(userId);
			await (await caches.open(cacheName)).put(request, response.clone());
			await trimCache(cacheName, 80);
		}
		return response;
	} catch (error) {
		if (!userId) throw error;
		const cached = await (await caches.open(privateCacheName(userId))).match(request);
		if (cached) return cached;
		throw error;
	}
}

async function trackCurrentUser(request) {
	const response = await fetch(request, { cache: "no-store" });
	if (response.ok) {
		try {
			const user = await response.clone().json();
			if (typeof user?.id === "string" && user.id) {
				const previousUser = await getActiveUser();
				if (previousUser && previousUser !== user.id) await caches.delete(privateCacheName(previousUser));
				await setActiveUser(user.id);
			}
		} catch {
			// Ignore malformed profile responses.
		}
	} else if (response.status === 401) {
		await clearActiveUser(true);
	}
	return response;
}

async function clearSessionAfterMutation(request) {
	const response = await fetch(request, { cache: "no-store" });
	if (response.ok) await clearActiveUser(true);
	return response;
}

async function collectionNavigation(request) {
	const cache = await caches.open(SHELL_CACHE);
	try {
		const response = await fetch(request, { cache: "no-store" });
		if (response.ok) await cache.put("/collection", response.clone());
		return response;
	} catch (error) {
		const cached = await cache.match("/collection");
		if (cached) return cached;
		throw error;
	}
}

async function onlineNavigation(request, pathname) {
	try {
		return await fetch(request, { cache: "no-store" });
	} catch (error) {
		if (pathname === "/" || pathname === "/play") {
			const cached = await (await caches.open(SHELL_CACHE)).match("/collection");
			if (cached) return Response.redirect(new URL("/collection", self.location.origin).href, 302);
		}
		throw error;
	}
}

async function staticAssetStrategy(request) {
	const cache = await caches.open(SHELL_CACHE);
	const cached = await cache.match(request);
	if (cached) return cached;
	const response = await fetch(request);
	if (cacheableResponse(response)) await cache.put(request, response.clone());
	return response;
}

async function requestComesFromCollection(event) {
	if (!event.clientId) return false;
	const client = await self.clients.get(event.clientId);
	if (!client) return false;
	try {
		return new URL(client.url).pathname === "/collection";
	} catch {
		return false;
	}
}

async function collectionImageStrategy(event, request) {
	if (!(await requestComesFromCollection(event))) return fetch(request);
	const cache = await caches.open(MEDIA_CACHE);
	const cached = await cache.match(request);
	try {
		const response = await fetch(request);
		if (cacheableResponse(response)) {
			await cache.put(request, response.clone());
			await trimCache(MEDIA_CACHE, 300);
		}
		return response;
	} catch (error) {
		if (cached) return cached;
		throw error;
	}
}

self.addEventListener("install", (event) => {
	self.skipWaiting();
	event.waitUntil(precacheCollectionShell());
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			const names = await caches.keys();
			await Promise.all(
				names.map((name) => {
					const isCurrentPrivate = name.startsWith(PRIVATE_CACHE_PREFIX) && name.endsWith(`-${VERSION}`);
					const isCurrentShared = [SHELL_CACHE, MEDIA_CACHE, META_CACHE].includes(name);
					return name.startsWith(CACHE_PREFIX) && !isCurrentPrivate && !isCurrentShared ? caches.delete(name) : Promise.resolve(false);
				}),
			);
			await self.clients.claim();
		})(),
	);
});

self.addEventListener("message", (event) => {
	if (event.data?.type !== "WIKICARD_CACHE_COLLECTION") return;
	const userId = typeof event.data.userId === "string" && event.data.userId.length <= 128 ? event.data.userId : "";
	const resources = Array.isArray(event.data.resources) ? event.data.resources.filter((value) => typeof value === "string") : [];
	event.waitUntil(Promise.all([precacheCollectionShell(resources), cacheCollectionApi(String(event.data.apiUrl ?? ""), userId)]));
});

self.addEventListener("fetch", (event) => {
	const request = event.request;
	const url = new URL(request.url);
	const sameOrigin = url.origin === self.location.origin;

	if (sameOrigin && request.method === "GET" && url.pathname === "/api/me") {
		event.respondWith(trackCurrentUser(request));
		return;
	}

	if (sameOrigin && ((request.method === "POST" && url.pathname === "/api/auth/logout") || (request.method === "DELETE" && url.pathname === "/api/me"))) {
		event.respondWith(clearSessionAfterMutation(request));
		return;
	}

	if (request.method !== "GET") return;

	if (sameOrigin && url.pathname === "/api/cards" && url.searchParams.get("owned") === "true") {
		event.respondWith(collectionDataStrategy(request));
		return;
	}

	if (sameOrigin && url.pathname.startsWith("/api/")) {
		event.respondWith(fetch(request, { cache: "no-store" }));
		return;
	}

	if (request.mode === "navigate") {
		if (url.pathname === "/collection") event.respondWith(collectionNavigation(request));
		else event.respondWith(onlineNavigation(request, url.pathname));
		return;
	}

	if (sameOrigin && url.pathname.startsWith("/assets/")) {
		event.respondWith(staticAssetStrategy(request));
		return;
	}

	if (request.destination === "image") event.respondWith(collectionImageStrategy(event, request));
});


self.addEventListener("push", (event) => {
	event.waitUntil(
		(async () => {
			const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
			if (windows.some((client) => client.visibilityState === "visible")) return;
			let payload = {};
			try {
				payload = event.data?.json() ?? {};
			} catch {
				payload = { body: event.data?.text() ?? "" };
			}
			const title = typeof payload.title === "string" && payload.title ? payload.title : "WikiCard";
			const body = typeof payload.body === "string" ? payload.body : "";
			const url = typeof payload.url === "string" && payload.url.startsWith("/") ? payload.url : "/play";
			const tag = typeof payload.tag === "string" ? payload.tag : "wikicard";
			await self.registration.showNotification(title, {
				body,
				icon: "/icon-192.png",
				badge: "/favicon-32.png",
				tag,
				renotify: false,
				data: { url },
			});
		})(),
	);
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	event.waitUntil(
		(async () => {
			const rawUrl = event.notification.data?.url;
			const target = new URL(typeof rawUrl === "string" ? rawUrl : "/play", self.location.origin);
			const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
			for (const client of windows) {
				if (new URL(client.url).origin !== self.location.origin) continue;
				await client.navigate(target.href);
				return client.focus();
			}
			return self.clients.openWindow(target.href);
		})(),
	);
});
