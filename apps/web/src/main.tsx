import React from "react";
import ReactDOM from "react-dom/client";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { router } from "./router";
import { AudioDirector } from "./components/AudioDirector";
import { playTone } from "./stores/audio";
import "./styles.css";
import "./experience.css";
import "./atelier.css";
import "./direction.css";
import "./casino.css";
import "./admin-cards.css";
import "./arcade.css";
import "./auth-landing.css";
import "./social-rework.css";
import "./navbar-fix.css";
import "./market-sell-fix.css";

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
