import React from "react";
import ReactDOM from "react-dom/client";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { router } from "./router";
import { AudioDirector } from "./components/AudioDirector";
import { playTone } from "./stores/audio";
import { registerWikiCardPwa } from "./lib/pwa";
import "./styles/core.css";
import "./styles/auth.css";
import "./styles/social.css";
import "./styles/shell.css";
import "./styles/commerce.css";
import "./styles/battle.css";
import "./styles/admin.css";
import "./styles/cards.css";
import "./styles/responsive.css";
import "./styles/theme.css";

const CHUNK_RELOAD_KEY = "wikicard:chunk-recovery";

function chunkErrorMessage(reason: unknown): string {
	if (reason instanceof Error) return reason.message;
	if (typeof reason === "string") return reason;
	return "";
}

function isDynamicImportFailure(reason: unknown): boolean {
	return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(
		chunkErrorMessage(reason)
	);
}

let chunkReloadRequested = false;
function reloadForFreshAssets(reason: unknown) {
	if (chunkReloadRequested) return;
	const message = chunkErrorMessage(reason);
	const asset = message.match(/\/assets\/[^\s"\'?)]+/i)?.[0] ?? (message.slice(0, 240) || "unknown-chunk");
	try {
		if (window.sessionStorage.getItem(CHUNK_RELOAD_KEY) === asset) return;
		window.sessionStorage.setItem(CHUNK_RELOAD_KEY, asset);
	} catch {
		// Storage can be unavailable in hardened/private contexts; a single in-memory guard still prevents duplicate reloads in this document.
	}
	chunkReloadRequested = true;
	window.location.reload();
}

window.addEventListener("vite:preloadError", (event) => {
	const preloadEvent = event as Event & { payload?: unknown };
	if (!isDynamicImportFailure(preloadEvent.payload)) return;
	event.preventDefault();
	reloadForFreshAssets(preloadEvent.payload);
});

window.addEventListener("unhandledrejection", (event) => {
	if (!isDynamicImportFailure(event.reason)) return;
	event.preventDefault();
	reloadForFreshAssets(event.reason);
});

registerWikiCardPwa();

const queryClient = new QueryClient({
	mutationCache: new MutationCache({ onError: () => playTone("error") }),
	defaultOptions: { queries: { retry: 1, staleTime: 15_000, refetchOnWindowFocus: false }, mutations: { retry: 0 } },
});
ReactDOM.createRoot(document.getElementById("root")!).render(
	<React.StrictMode>
		<QueryClientProvider client={queryClient}>
			<AudioDirector />
			<RouterProvider router={router} context={{ queryClient }} />
		</QueryClientProvider>
	</React.StrictMode>
);
