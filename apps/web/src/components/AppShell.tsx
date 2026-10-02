import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
	ArrowRight,
	BookOpen,
	Boxes,
	Coins,
	Crown,
	Handshake,
	Home,
	LogOut,
	Menu,
	ShieldCheck,
	ShoppingBag,
	Swords,
	Trophy,
	UserRound,
	Users,
	Volume2,
	VolumeX,
	X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { disablePushNotifications } from "../lib/pwa";
import { BACKGROUND_RESYNC_MS, disconnectRealtimeSocket } from "../lib/realtime";
import { playTone, useAudioStore } from "../stores/audio";
import { SiteFooter } from "./SiteFooter";
import { BrandMark } from "./BrandMark";
import { AudioSettingsPopover } from "./AudioSettings";
import { NotificationCenter } from "./NotificationCenter";
import { PwaBanner } from "./PwaBanner";

interface Me {
	username: string;
	avatarUrl?: string | null;
	role: "USER" | "VIP" | "ADMIN";
	level: number;
	xp: number;
	wallet?: { balance: string };
}

const nav = [
	["/play", "Accueil", Home],
	["/collection", "Collection", Boxes],
	["/library", "Librairie", BookOpen],
	["/market", "Marché", Coins],
	["/shop", "Boutique", ShoppingBag],
	["/friends", "Amis", Handshake],
	["/quests", "Quêtes", BookOpen],
	["/profile", "Profil", UserRound],
	["/battle", "Combat", Swords],
	["/guilds", "Guildes", Users],
	["/leaderboard", "Classement", Trophy],
] as const;

const primaryRoutes = nav.filter(([to]) => ["/play", "/collection", "/market", "/friends", "/battle"].includes(to));
const mobilePrimaryRoutes = primaryRoutes.filter(([to]) => to !== "/friends");
const explorerRoutes = nav.filter(([to]) => to !== "/profile");

export function AppShell() {
	const [atlasOpen, setAtlasOpen] = useState(false);
	const [audioOpen, setAudioOpen] = useState(false);
	const audioTriggerRef = useRef<HTMLButtonElement>(null);
	const audioPopoverRef = useRef<HTMLDivElement>(null);
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const pathname = useRouterState({ select: (state) => state.location.pathname });
	const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me"), staleTime: BACKGROUND_RESYNC_MS, refetchOnWindowFocus: false, refetchInterval: BACKGROUND_RESYNC_MS });
	const audio = useAudioStore();

	useEffect(() => {
		const keepCollectionOnly = () => {
			if (!navigator.onLine && pathname !== "/collection") void navigate({ to: "/collection", replace: true });
		};
		keepCollectionOnly();
		window.addEventListener("offline", keepCollectionOnly);
		return () => window.removeEventListener("offline", keepCollectionOnly);
	}, [navigate, pathname]);

	useEffect(() => {
		if (!audioOpen) return;

		const handlePointerDown = (event: PointerEvent) => {
			const target = event.target;
			if (!(target instanceof Node)) return;
			if (audioPopoverRef.current?.contains(target) || audioTriggerRef.current?.contains(target)) return;
			setAudioOpen(false);
		};

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") setAudioOpen(false);
		};

		document.addEventListener("pointerdown", handlePointerDown);
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("pointerdown", handlePointerDown);
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [audioOpen]);

	async function logout() {
		await disablePushNotifications().catch(() => undefined);
		await api("/auth/logout", { method: "POST" });
		disconnectRealtimeSocket();
		queryClient.clear();
		await navigate({ to: "/" });
	}

	function openAtlas() {
		playTone("cardSlide");
		setAtlasOpen(true);
	}

	function closeAtlas() {
		playTone("tap");
		setAtlasOpen(false);
	}

	function chooseAtlasPage() {
		playTone("cardFlip");
		setAtlasOpen(false);
	}

	const routeLinks = explorerRoutes.map(([to, label, Icon]) => (
		<Link key={to} to={to} activeProps={{ className: "active" }} onClick={chooseAtlasPage}>
			<span className="atlas-route-icon">
				<Icon size={18} />
			</span>
			<span className="atlas-route-label">{label}</span>
		</Link>
	));

	return (
		<div className="app-shell atlas-shell">
			<header className="atlas-topbar">
				<Link to="/play" className="atlas-brand" aria-label="WikiCard - accueil" onClick={() => playTone("nav")}>
					<BrandMark />
					<span className="atlas-brand-copy">
						<b>WikiCard</b>
						<small>JEU TCG</small>
					</span>
				</Link>

				<nav className="atlas-route-strip" aria-label="Navigation principale">
					{primaryRoutes.map(([to, label, Icon]) => (
						<Link key={to} to={to} activeProps={{ className: "active" }} aria-label={label} title={label} onClick={() => playTone("nav")}>
							<Icon size={16} />
							<span>{label}</span>
						</Link>
					))}
					<button type="button" className={atlasOpen ? "atlas-more active" : "atlas-more"} onClick={openAtlas} aria-label="Explorer" title="Explorer">
						<Menu size={17} />
						<span>Explorer</span>
					</button>
				</nav>

				<div className="atlas-account">
					<Link
						to="/profile"
						className="atlas-player atlas-player-link"
						activeProps={{ className: "atlas-player atlas-player-link active" }}
						aria-label={`Ouvrir le profil de ${me?.username ?? "Joueur"}`}
						title="Mon profil"
						onClick={() => playTone("nav")}>
						<span>{me?.avatarUrl ? <img src={me.avatarUrl} alt="" /> : (me?.username?.slice(0, 1).toUpperCase() ?? "?")}</span>
						<div>
							<b>{me?.username ?? "Joueur"}</b>
							<small>NIV. {me?.level ?? 1}</small>
						</div>
						{me?.role === "VIP" && <Crown size={14} aria-label="VIP" />}
					</Link>
					{me?.wallet && (
						<Link
							to="/shop"
							className="atlas-wallet"
							aria-label={`${me.wallet.balance} crédits disponibles, ouvrir la boutique`}
							title="Mes crédits"
							onClick={() => playTone("nav")}>
							<Coins size={14} />
							<strong>{me.wallet.balance}</strong>
							<span>C</span>
						</Link>
					)}
					<div className="atlas-actions">
						<NotificationCenter />
						{me?.role === "ADMIN" && (
							<Link
								to="/admin"
								className="atlas-admin-link"
								activeProps={{ className: "atlas-admin-link active" }}
								aria-label="Administration"
								title="Administration"
								onClick={() => playTone("nav")}>
								<ShieldCheck size={17} />
							</Link>
						)}
						<button
							ref={audioTriggerRef}
							type="button"
							className={audioOpen ? "active" : undefined}
							onClick={() => {
								playTone("tap");
								setAudioOpen((value) => !value);
							}}
							aria-label="Réglages audio"
							aria-haspopup="dialog"
							aria-expanded={audioOpen}
							title="Réglages audio">
							{audio.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
						</button>
						<button
							type="button"
							onClick={() => {
								playTone("tap");
								void logout();
							}}
							aria-label="Déconnexion"
							title="Déconnexion">
							<LogOut size={17} />
						</button>
					</div>
				</div>
			</header>

			<PwaBanner />
			{audioOpen && (
				<>
					<div className="audio-settings-backdrop" aria-hidden="true" onPointerDown={() => setAudioOpen(false)} />
					<AudioSettingsPopover ref={audioPopoverRef} onClose={() => setAudioOpen(false)} />
				</>
			)}

			<main className="game-main atlas-main">
				<Outlet />
			</main>
			<SiteFooter />

			<nav className="atlas-mobile-dock" aria-label="Navigation mobile">
				{mobilePrimaryRoutes.map(([to, label, Icon]) => (
					<Link key={to} to={to} activeProps={{ className: "active" }} onClick={() => playTone("nav")}>
						<Icon size={20} />
						<span>{label}</span>
					</Link>
				))}
				<NotificationCenter realtime={false} variant="mobile" />
				<button type="button" className={atlasOpen ? "active" : ""} onClick={openAtlas}>
					<Menu size={20} />
					<span>Menu</span>
				</button>
			</nav>

			<AnimatePresence>
				{atlasOpen && (
					<motion.div
						className="atlas-overlay"
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={{ duration: 0.17 }}
						onClick={closeAtlas}>
						<motion.section
							className="atlas-map"
							initial={{ opacity: 0, y: 34, scale: 0.92, rotateX: -10 }}
							animate={{ opacity: 1, y: 0, scale: 1, rotateX: 0 }}
							exit={{ opacity: 0, y: -22, scale: 0.94, rotateX: 8 }}
							transition={{ type: "spring", stiffness: 370, damping: 30, mass: 0.72 }}
							style={{ transformPerspective: 1200, transformOrigin: "50% 0%" }}
							onClick={(event) => event.stopPropagation()}>
							<div className="atlas-map-head">
								<div>
									<span className="atlas-map-kicker">NAVIGATION</span>
									<h2>Explorer WikiCard</h2>
									<p>Retrouvez vos espaces de jeu et votre compte.</p>
								</div>
								<button type="button" onClick={closeAtlas} aria-label="Fermer">
									<X size={20} />
								</button>
							</div>

							<nav className="atlas-map-grid">
								{routeLinks}
								{me?.role === "ADMIN" && (
									<Link to="/admin" activeProps={{ className: "active" }} onClick={chooseAtlasPage}>
										<span className="atlas-route-icon">
											<ShieldCheck size={18} />
										</span>
										<span className="atlas-route-label">Administration</span>
									</Link>
								)}
							</nav>

							<Link to="/profile" className="atlas-profile-card" activeProps={{ className: "atlas-profile-card active" }} onClick={chooseAtlasPage}>
								<span className="atlas-profile-card-avatar">
									{me?.avatarUrl ? <img src={me.avatarUrl} alt="" /> : (me?.username?.slice(0, 1).toUpperCase() ?? "?")}
								</span>
								<span className="atlas-profile-card-copy">
									<small>PROFIL JOUEUR</small>
									<strong>{me?.username ?? "Joueur"}</strong>
									<span>
										Niveau {me?.level ?? 1} · {me?.xp ?? 0} XP{me?.role === "ADMIN" ? " · Admin" : me?.role === "VIP" ? " · VIP" : ""}
									</span>
								</span>
								<ArrowRight size={17} />
							</Link>

							{me?.wallet && (
								<Link to="/shop" className="atlas-wallet atlas-wallet-menu" onClick={chooseAtlasPage}>
									<Coins size={16} />
									<span>Mes crédits</span>
									<strong>{me.wallet.balance} C</strong>
									<ArrowRight size={15} />
								</Link>
							)}

							<div className="atlas-map-footer">
								<div className="atlas-map-actions">
									<button
										type="button"
										onClick={() => {
											playTone("tap");
											setAtlasOpen(false);
											setAudioOpen(true);
										}}>
										<Volume2 size={18} /> Réglages audio
									</button>
									<button type="button" onClick={logout}>
										<LogOut size={18} /> Quitter
									</button>
								</div>
							</div>
						</motion.section>
					</motion.div>
				)}
			</AnimatePresence>
		</div>
	);
}
