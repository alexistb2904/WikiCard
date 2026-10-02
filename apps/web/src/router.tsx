import { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, createRoute, createRouter, Outlet, redirect } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { api, ApiError } from "./lib/api";
import { BACKGROUND_RESYNC_MS } from "./lib/realtime";
import { SeoManager } from "./components/SeoManager";
import { LoginPage } from "./pages/LoginPage";
import { PasswordResetPage } from "./pages/PasswordResetPage";

const AppShell = lazy(() => import("./components/AppShell").then((module) => ({ default: module.AppShell })));
const HomePage = lazy(() => import("./pages/HomePage").then((module) => ({ default: module.HomePage })));
const CollectionPage = lazy(() => import("./pages/CollectionPage").then((module) => ({ default: module.CollectionPage })));
const LibraryPage = lazy(() => import("./pages/CollectionPage").then((module) => ({ default: module.LibraryPage })));
const MarketPage = lazy(() => import("./pages/MarketPage").then((module) => ({ default: module.MarketPage })));
const ShopPage = lazy(() => import("./pages/ShopPage").then((module) => ({ default: module.ShopPage })));
const QuestsPage = lazy(() => import("./pages/QuestsPage").then((module) => ({ default: module.QuestsPage })));
const ProfilePage = lazy(() => import("./pages/ProfilePage").then((module) => ({ default: module.ProfilePage })));
const PublicProfilePage = lazy(() => import("./pages/PublicProfilePage").then((module) => ({ default: module.PublicProfilePage })));
const FriendsPage = lazy(() => import("./pages/FriendsPage").then((module) => ({ default: module.FriendsPage })));
const FriendProfilePage = lazy(() => import("./pages/FriendsPage").then((module) => ({ default: module.FriendProfilePage })));
const BattlePage = lazy(() => import("./pages/BattlePage").then((module) => ({ default: module.BattlePage })));
const BattleDetailPage = lazy(() => import("./pages/BattleDetailPage").then((module) => ({ default: module.BattleDetailPage })));
const GuildsPage = lazy(() => import("./pages/GuildsPage").then((module) => ({ default: module.GuildsPage })));
const LeaderboardPage = lazy(() => import("./pages/LeaderboardPage").then((module) => ({ default: module.LeaderboardPage })));
const AdminPage = lazy(() => import("./pages/AdminPage").then((module) => ({ default: module.AdminPage })));
const LegalPage = lazy(() => import("./pages/LegalPage").then((module) => ({ default: module.LegalPage })));
const WikiMasterVsWikiCardPage = lazy(() => import("./pages/WikiMasterVsWikiCardPage").then((module) => ({ default: module.WikiMasterVsWikiCardPage })));
const CollectionAuthorizationPage = lazy(() => import("./pages/CollectionAuthorizationPage").then((module) => ({ default: module.CollectionAuthorizationPage })));

const POST_AUTH_REDIRECT_KEY = "wikicard:post-auth-redirect";

export interface RouterContext {
	queryClient: QueryClient;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
	component: () => (
		<>
			<SeoManager />
			<Suspense
				fallback={
					<div className="route-loading" role="status">
						Chargement de la page…
					</div>
				}>
				<Outlet />
			</Suspense>
		</>
	),
});

async function redirectAuthenticatedSession(context: RouterContext) {
	try {
		await context.queryClient.fetchQuery({
			queryKey: ["me"],
			queryFn: () => api("/me"),
			staleTime: BACKGROUND_RESYNC_MS,
		});
	} catch {
		return;
	}
	throw redirect({ to: "/play" });
}

const landingRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/",
	component: LoginPage,
	beforeLoad: async ({ context }) => redirectAuthenticatedSession(context),
});
const forgotPasswordRoute = createRoute({ getParentRoute: () => rootRoute, path: "/forgot-password", component: () => <PasswordResetPage mode="request" /> });
const resetPasswordRoute = createRoute({ getParentRoute: () => rootRoute, path: "/reset-password", component: () => <PasswordResetPage mode="reset" /> });
const loginRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/login",
	beforeLoad: async ({ context }) => {
		await redirectAuthenticatedSession(context);
		throw redirect({ to: "/" });
	},
	component: LoginPage,
});
const privacyRoute = createRoute({ getParentRoute: () => rootRoute, path: "/privacy", component: () => <LegalPage kind="privacy" /> });
const dataRightsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/data-rights", component: () => <LegalPage kind="data-rights" /> });
const cookiesRoute = createRoute({ getParentRoute: () => rootRoute, path: "/cookies", component: () => <LegalPage kind="cookies" /> });
const termsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/terms", component: () => <LegalPage kind="terms" /> });
const communityRulesRoute = createRoute({ getParentRoute: () => rootRoute, path: "/community-rules", component: () => <LegalPage kind="community" /> });
const legalRoute = createRoute({ getParentRoute: () => rootRoute, path: "/legal", component: () => <LegalPage kind="legal" /> });
const wikiMasterComparisonRoute = createRoute({ getParentRoute: () => rootRoute, path: "/alternative-wikimaster", component: WikiMasterVsWikiCardPage });
const legacyWikiMasterComparisonRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/wikimaster-vs-wikicard",
	beforeLoad: () => {
		throw redirect({ to: "/alternative-wikimaster" });
	},
	component: WikiMasterVsWikiCardPage,
});

const authenticated = createRoute({
	getParentRoute: () => rootRoute,
	id: "_authenticated",
	beforeLoad: async ({ context, location }) => {
		if (typeof navigator !== "undefined" && !navigator.onLine && location.pathname === "/collection") return;
		try {
			await context.queryClient.fetchQuery({ queryKey: ["me"], queryFn: () => api("/me"), staleTime: BACKGROUND_RESYNC_MS });
		} catch (error) {
			if (error instanceof ApiError && error.status === 401) {
				if (typeof window !== "undefined" && location.pathname === "/collection/authorize") {
					window.sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, `${window.location.pathname}${window.location.search}`);
				}
				throw redirect({ to: "/" });
			}
			throw error;
		}
	},
	component: AppShell,
});

const homeRoute = createRoute({
	getParentRoute: () => authenticated,
	path: "/play",
	beforeLoad: () => {
		if (typeof window === "undefined") return;
		const pending = window.sessionStorage.getItem(POST_AUTH_REDIRECT_KEY);
		if (!pending?.startsWith("/collection/authorize?")) return;
		window.sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
		window.location.replace(pending);
	},
	component: HomePage,
});
const collectionRoute = createRoute({ getParentRoute: () => authenticated, path: "/collection", component: CollectionPage });
const libraryRoute = createRoute({ getParentRoute: () => authenticated, path: "/library", component: LibraryPage });
const marketRoute = createRoute({ getParentRoute: () => authenticated, path: "/market", component: MarketPage });
const shopRoute = createRoute({ getParentRoute: () => authenticated, path: "/shop", component: ShopPage });
const questsRoute = createRoute({ getParentRoute: () => authenticated, path: "/quests", component: QuestsPage });
const profileRoute = createRoute({ getParentRoute: () => authenticated, path: "/profile", component: ProfilePage });
const collectionAuthorizationRoute = createRoute({ getParentRoute: () => authenticated, path: "/collection/authorize", component: CollectionAuthorizationPage });
const publicProfileRoute = createRoute({ getParentRoute: () => authenticated, path: "/user/$username", component: PublicProfilePage });
const friendsRoute = createRoute({ getParentRoute: () => authenticated, path: "/friends", component: FriendsPage });
const friendProfileRoute = createRoute({ getParentRoute: () => authenticated, path: "/friends/$userId", component: FriendProfilePage });
const battleRoute = createRoute({ getParentRoute: () => authenticated, path: "/battle", component: BattlePage });
const battleDetailRoute = createRoute({ getParentRoute: () => authenticated, path: "/battle/$id", component: BattleDetailPage });
const guildsRoute = createRoute({ getParentRoute: () => authenticated, path: "/guilds", component: GuildsPage });
const leaderboardRoute = createRoute({ getParentRoute: () => authenticated, path: "/leaderboard", component: LeaderboardPage });
const adminRoute = createRoute({
	getParentRoute: () => authenticated,
	path: "/admin",
	beforeLoad: async ({ context }) => {
		const me = await context.queryClient.fetchQuery({
			queryKey: ["me"],
			queryFn: () => api<{ role: string }>("/me"),
			staleTime: BACKGROUND_RESYNC_MS,
		});
		if (me.role !== "ADMIN") throw redirect({ to: "/play" });
	},
	component: AdminPage,
});

const routeTree = rootRoute.addChildren([
	landingRoute,
	loginRoute,
	forgotPasswordRoute,
	resetPasswordRoute,
	privacyRoute,
	dataRightsRoute,
	cookiesRoute,
	termsRoute,
	communityRulesRoute,
	legalRoute,
	wikiMasterComparisonRoute,
	legacyWikiMasterComparisonRoute,
	authenticated.addChildren([
		homeRoute,
		collectionRoute,
		libraryRoute,
		marketRoute,
		shopRoute,
		questsRoute,
		profileRoute,
		collectionAuthorizationRoute,
		publicProfileRoute,
		friendsRoute,
		friendProfileRoute,
		battleRoute,
		battleDetailRoute,
		guildsRoute,
		leaderboardRoute,
		adminRoute,
	]),
]);

export const router = createRouter({ routeTree, context: { queryClient: undefined as unknown as QueryClient }, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}
