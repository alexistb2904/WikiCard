import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, BookOpen, Boxes, Coins, Crown, Home, LogOut, Menu, ShieldCheck, Swords, Trophy, UserRound, Users, Volume2, VolumeX, X } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { playTone, useAudioStore } from "../stores/audio";
import { SiteFooter } from "./SiteFooter";
import { BrandMark } from "./BrandMark";
import { AudioSettingsPopover } from "./AudioSettings";

interface Me {
	username: string;
	role: "USER" | "VIP" | "ADMIN";
	level: number;
	xp: number;
	wallet?: { balance: string };
}

const nav = [
	["/", "Accueil", Home],
	["/collection", "Collection", Boxes],
	["/library", "Librairie", BookOpen],
	["/market", "Marché", Coins],
	["/quests", "Quêtes", BookOpen],
	["/profile", "Profil", UserRound],
	["/battle", "Combat", Swords],
	["/guilds", "Guildes", Users],
	["/leaderboard", "Classement", Trophy],
] as const;

const primaryRoutes = nav.filter(([to]) => ["/", "/collection", "/market", "/battle"].includes(to));

export function AppShell() {
	const [atlasOpen, setAtlasOpen] = useState(false);
	const [audioOpen, setAudioOpen] = useState(false);
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me"), staleTime: 30_000, refetchOnWindowFocus: true, refetchInterval: 60_000 });
	const audio = useAudioStore();

	async function logout() {
		await api("/auth/logout", { method: "POST" });
		queryClient.clear();
		await navigate({ to: "/login" });
	}

	const routeLinks = nav.map(([to, label, Icon]) => (
		<Link
			key={to}
			to={to}
			activeProps={{ className: "active" }}
			onClick={() => {
				playTone("nav");
				setAtlasOpen(false);
			}}>
			<span className="atlas-route-icon">
				<Icon size={18} />
			</span>
			<span className="atlas-route-label">{label}</span>
		</Link>
	));

	return (
		<div className="app-shell atlas-shell">
			<header className="atlas-topbar">
				<Link to="/" className="atlas-brand" aria-label="WikiCard — accueil" onClick={() => playTone("nav")}>
					<BrandMark />
					<span className="atlas-brand-copy">
						<b>WikiCard</b>
						<small>ENCYCLOPEDIA TCG</small>
					</span>
				</Link>

				<nav className="atlas-route-strip" aria-label="Navigation principale">
					{primaryRoutes.map(([to, label, Icon]) => (
						<Link key={to} to={to} activeProps={{ className: "active" }} aria-label={label} title={label} onClick={() => playTone("nav")}>
							<Icon size={16} />
							<span>{label}</span>
						</Link>
					))}
					<button
						type="button"
						className={atlasOpen ? "atlas-more active" : "atlas-more"}
						onClick={() => {
							playTone("drawer");
							setAtlasOpen(true);
						}}
						aria-label="Explorer"
						title="Explorer">
						<Menu size={17} />
						<span>Explorer</span>
					</button>
				</nav>

				<div className="atlas-account">
					<div className="atlas-player">
						<span>{me?.username?.slice(0, 1).toUpperCase() ?? "?"}</span>
						<div>
							<b>{me?.username ?? "Joueur"}</b>
							<small>NIV. {me?.level ?? 1}</small>
						</div>
						{me?.role === "VIP" && <Crown size={14} />}
					</div>
					{me?.wallet && (
						<Link to="/market" className="atlas-wallet" aria-label={`${me.wallet.balance} crédits disponibles, ouvrir le marché`}>
							<Coins size={14} />
							<strong>{me.wallet.balance}</strong>
							<span>C</span>
						</Link>
					)}
					<div className="atlas-actions">
						<Link to="/profile" activeProps={{ className: "active" }} aria-label="Mon profil" title="Mon profil" onClick={() => playTone("nav")}>
							<UserRound size={17} />
						</Link>
						{me?.role === "ADMIN" && (
							<Link
								to="/admin"
								className="atlas-admin-link"
								activeProps={{ className: "atlas-admin-link active" }}
								aria-label="Administration"
								onClick={() => playTone("nav")}>
								<ShieldCheck size={17} />
							</Link>
						)}
						<button
							type="button"
							onClick={() => {
								playTone("tap");
								setAudioOpen((value) => !value);
							}}
							aria-label="Réglages audio">
							{audio.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
						</button>
						<button
							type="button"
							onClick={() => {
								playTone("tap");
								void logout();
							}}
							aria-label="Déconnexion">
							<LogOut size={17} />
						</button>
					</div>
				</div>
			</header>

			{audioOpen && <AudioSettingsPopover />}

			<main className="game-main atlas-main">
				<Outlet />
			</main>
			<SiteFooter />

			<nav className="atlas-mobile-dock" aria-label="Navigation mobile">
				{primaryRoutes.map(([to, label, Icon]) => (
					<Link key={to} to={to} activeProps={{ className: "active" }} onClick={() => playTone("nav")}>
						<Icon size={20} />
						<span>{label}</span>
					</Link>
				))}
				<button
					type="button"
					className={atlasOpen ? "active" : ""}
					onClick={() => {
						playTone("drawer");
						setAtlasOpen(true);
					}}>
					<Menu size={20} />
					<span>Menu</span>
				</button>
			</nav>

			<AnimatePresence>
				{atlasOpen && (
					<motion.div className="atlas-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setAtlasOpen(false)}>
						<motion.section
							className="atlas-map"
							initial={{ opacity: 0, y: -10, scale: 0.985 }}
							animate={{ opacity: 1, y: 0, scale: 1 }}
							exit={{ opacity: 0, y: -8, scale: 0.99 }}
							onClick={(event) => event.stopPropagation()}>
							<div className="atlas-map-head">
								<div>
									<span className="atlas-map-kicker">NAVIGATION</span>
									<h2>Explorer WikiCard</h2>
								</div>
								<button
									type="button"
									onClick={() => {
										playTone("drawer");
										setAtlasOpen(false);
									}}
									aria-label="Fermer">
									<X size={20} />
								</button>
							</div>
							<nav className="atlas-map-grid">
								{routeLinks}
								{me?.role === "ADMIN" && (
									<Link to="/admin" activeProps={{ className: "active" }} onClick={() => setAtlasOpen(false)}>
										<span className="atlas-route-icon">
											<ShieldCheck size={18} />
										</span>
										<span className="atlas-route-label">Administration</span>
									</Link>
								)}
							</nav>
							{me?.wallet && (
								<Link to="/market" className="atlas-wallet atlas-wallet-menu" onClick={() => setAtlasOpen(false)}>
									<Coins size={16} />
									<span>Mes crédits</span>
									<strong>{me.wallet.balance} C</strong>
									<ArrowRight size={15} />
								</Link>
							)}
							<div className="atlas-map-footer">
								<div className="atlas-player">
									<span>{me?.username?.slice(0, 1).toUpperCase() ?? "?"}</span>
									<div>
										<b>{me?.username ?? "Joueur"}</b>
										<small>Niveau {me?.level ?? 1}</small>
									</div>
								</div>
								<div className="atlas-map-actions">
									<button
										type="button"
										onClick={() => {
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
