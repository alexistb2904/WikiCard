import { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, createRoute, createRouter, Outlet, redirect } from "@tanstack/react-router";
import { api, ApiError } from "./lib/api";
import { AppShell } from "./components/AppShell";
import { LoginPage } from "./pages/LoginPage";
import { HomePage } from "./pages/HomePage";
import { CollectionPage } from "./pages/CollectionPage";
import { MarketPage } from "./pages/MarketPage";
import { QuestsPage } from "./pages/QuestsPage";
import { BattlePage } from "./pages/BattlePage";
import { BattleDetailPage } from "./pages/BattleDetailPage";
import { GuildsPage } from "./pages/GuildsPage";
import { LeaderboardPage } from "./pages/LeaderboardPage";
import { AdminPage } from "./pages/AdminPage";

export interface RouterContext { queryClient: QueryClient }
const rootRoute = createRootRouteWithContext<RouterContext>()({ component: () => <Outlet /> });
const loginRoute = createRoute({ getParentRoute: () => rootRoute, path: "/login", component: LoginPage });
const authenticated = createRoute({
  getParentRoute: () => rootRoute,
  id: "_authenticated",
  beforeLoad: async ({ context }) => {
    try { await context.queryClient.ensureQueryData({ queryKey: ["me"], queryFn: () => api("/me"), staleTime: 30_000 }); }
    catch (error) { if (error instanceof ApiError && error.status === 401) throw redirect({ to: "/login" }); throw error; }
  },
  component: AppShell,
});
const homeRoute = createRoute({ getParentRoute: () => authenticated, path: "/", component: HomePage });
const collectionRoute = createRoute({ getParentRoute: () => authenticated, path: "/collection", component: CollectionPage });
const marketRoute = createRoute({ getParentRoute: () => authenticated, path: "/market", component: MarketPage });
const questsRoute = createRoute({ getParentRoute: () => authenticated, path: "/quests", component: QuestsPage });
const battleRoute = createRoute({ getParentRoute: () => authenticated, path: "/battle", component: BattlePage });
const battleDetailRoute = createRoute({ getParentRoute: () => authenticated, path: "/battle/$id", component: BattleDetailPage });
const guildsRoute = createRoute({ getParentRoute: () => authenticated, path: "/guilds", component: GuildsPage });
const leaderboardRoute = createRoute({ getParentRoute: () => authenticated, path: "/leaderboard", component: LeaderboardPage });
const adminRoute = createRoute({ getParentRoute: () => authenticated, path: "/admin", component: AdminPage });
const routeTree = rootRoute.addChildren([loginRoute, authenticated.addChildren([homeRoute, collectionRoute, marketRoute, questsRoute, battleRoute, battleDetailRoute, guildsRoute, leaderboardRoute, adminRoute])]);
export const router = createRouter({ routeTree, context: { queryClient: undefined as unknown as QueryClient }, defaultPreload: "intent" });
declare module "@tanstack/react-router" { interface Register { router: typeof router } }
