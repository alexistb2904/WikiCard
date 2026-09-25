type PwaInstallState = "installed" | "available" | "browser" | "samsung-browser";

interface BeforeInstallPromptEvent extends Event {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let initialized = false;
const listeners = new Set<() => void>();

function emitInstallState() {
	for (const listener of listeners) listener();
}

function isStandalone() {
	return window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

export function isSamsungInternet() {
	return typeof navigator !== "undefined" && /SamsungBrowser\//i.test(navigator.userAgent);
}

export function registerWikiCardPwa() {
	if (initialized || typeof window === "undefined") return;
	initialized = true;

	window.addEventListener("beforeinstallprompt", (event) => {
		event.preventDefault();
		if (isSamsungInternet()) {
			deferredInstallPrompt = null;
			emitInstallState();
			return;
		}
		deferredInstallPrompt = event as BeforeInstallPromptEvent;
		emitInstallState();
	});

	window.addEventListener("appinstalled", () => {
		deferredInstallPrompt = null;
		emitInstallState();
	});

	if (import.meta.env.PROD && "serviceWorker" in navigator) {
		void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
	}
}

export function getPwaInstallState(): PwaInstallState {
	if (isStandalone()) return "installed";
	if (isSamsungInternet()) return "samsung-browser";
	return deferredInstallPrompt ? "available" : "browser";
}

export function subscribePwaInstall(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export async function promptPwaInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
	if (!deferredInstallPrompt) return "unavailable";
	const prompt = deferredInstallPrompt;
	await prompt.prompt();
	const choice = await prompt.userChoice;
	if (choice.outcome === "accepted") deferredInstallPrompt = null;
	emitInstallState();
	return choice.outcome;
}

function currentShellResources() {
	if (typeof window === "undefined") return [] as string[];
	const resources = new Set<string>();
	for (const entry of performance.getEntriesByType("resource")) {
		try {
			const url = new URL(entry.name);
			if (url.origin === window.location.origin && url.pathname.startsWith("/assets/")) resources.add(url.href);
		} catch {
			// Ignore malformed or browser-internal performance entries.
		}
	}
	document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>("script[src], link[rel=stylesheet][href]").forEach((element) => {
		const value = element instanceof HTMLScriptElement ? element.src : element.href;
		try {
			const url = new URL(value, window.location.origin);
			if (url.origin === window.location.origin && url.pathname.startsWith("/assets/")) resources.add(url.href);
		} catch {
			// Ignore malformed URLs.
		}
	});
	return Array.from(resources).slice(0, 80);
}

export function cacheCollectionForOffline(apiUrl: string, userId: string) {
	if (!("serviceWorker" in navigator) || !navigator.onLine || !userId) return;
	void navigator.serviceWorker.ready.then((registration) => {
		const worker = navigator.serviceWorker.controller ?? registration.active;
		worker?.postMessage({
			type: "WIKICARD_CACHE_COLLECTION",
			apiUrl: new URL(apiUrl, window.location.origin).href,
			userId,
			resources: currentShellResources(),
		});
	});
}
