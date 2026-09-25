import { api } from "./api";

type PwaInstallState = "installed" | "available" | "browser";
export type PushNotificationState = "unsupported" | "denied" | "available" | "subscribed";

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


export function registerWikiCardPwa() {
	if (initialized || typeof window === "undefined") return;
	initialized = true;

	window.addEventListener("beforeinstallprompt", (event) => {
		event.preventDefault();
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

const PUSH_STATE_EVENT = "wikicard:push-state";

function notifyPushStateChanged() {
	window.dispatchEvent(new Event(PUSH_STATE_EVENT));
}

export function subscribePushState(listener: () => void) {
	window.addEventListener(PUSH_STATE_EVENT, listener);
	return () => window.removeEventListener(PUSH_STATE_EVENT, listener);
}

function urlBase64ToUint8Array(value: string) {
	const padding = "=".repeat((4 - (value.length % 4)) % 4);
	const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
	const raw = window.atob(base64);
	const output = new Uint8Array(raw.length);
	for (let index = 0; index < raw.length; index += 1) output[index] = raw.charCodeAt(index);
	return output.buffer as ArrayBuffer;
}

async function pushRegistration() {
	if (!("serviceWorker" in navigator)) return null;
	return navigator.serviceWorker.getRegistration();
}

export async function getPushNotificationState(): Promise<PushNotificationState> {
	if (typeof window === "undefined" || !("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) return "unsupported";
	if (Notification.permission === "denied") return "denied";
	const registration = await pushRegistration();
	if (!registration) return "unsupported";
	const subscription = await registration.pushManager.getSubscription();
	return subscription ? "subscribed" : "available";
}

export async function enablePushNotifications(): Promise<PushNotificationState> {
	if (typeof window === "undefined" || !("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) return "unsupported";
	const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
	if (permission !== "granted") {
		notifyPushStateChanged();
		return permission === "denied" ? "denied" : "available";
	}

	const registration = await navigator.serviceWorker.ready;
	let subscription = await registration.pushManager.getSubscription();
	if (!subscription) {
		const { publicKey } = await api<{ publicKey: string }>("/push/config");
		subscription = await registration.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: urlBase64ToUint8Array(publicKey),
		});
	}

	const serialized = subscription.toJSON();
	if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys?.auth) throw new Error("Abonnement push incomplet");
	await api("/push/subscriptions", {
		method: "POST",
		body: JSON.stringify({ endpoint: serialized.endpoint, keys: { p256dh: serialized.keys.p256dh, auth: serialized.keys.auth } }),
	});
	notifyPushStateChanged();
	return "subscribed";
}

export function requestPushNotificationsFromGameplayAction() {
	if (typeof window === "undefined" || !("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) return;
	if (Notification.permission === "denied") return;

	if (Notification.permission === "default") {
		void enablePushNotifications().catch(() => undefined);
		return;
	}

	void navigator.serviceWorker.ready
		.then(async (registration) => {
			const subscription = await registration.pushManager.getSubscription();
			if (!subscription) await enablePushNotifications();
		})
		.catch(() => undefined);
}

export async function disablePushNotifications(): Promise<PushNotificationState> {
	if (!("serviceWorker" in navigator)) return "unsupported";
	const registration = await pushRegistration();
	const subscription = await registration?.pushManager.getSubscription();
	if (!subscription) {
		notifyPushStateChanged();
		return "available";
	}
	const endpoint = subscription.endpoint;
	await subscription.unsubscribe();
	await api("/push/subscriptions", { method: "DELETE", body: JSON.stringify({ endpoint }) }).catch(() => undefined);
	notifyPushStateChanged();
	return "available";
}
