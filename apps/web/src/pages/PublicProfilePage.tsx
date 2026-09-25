import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { Crown, ShieldCheck, Sparkles, Swords, Users } from "lucide-react";
import { api } from "../lib/api";
import type { CardDefinition } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
import { CardDetailModal } from "../components/CardDetailModal";
import { Panel } from "../components/ui";
import { ReportAction } from "../components/ReportAction";

type PublicPlayer = {
	id: string;
	username: string;
	avatarUrl?: string | null;
	role: "USER" | "VIP" | "ADMIN";
	level: number;
	xp: number;
	wins: number;
	losses: number;
	createdAt: string;
	collection: { copies: number; discovered: number };
	winRatio: number;
	guildMemberships: Array<{
		role: string;
		guild: { id: string; name: string; tag: string; logoUrl?: string | null; level: number };
	}>;
	showcase: Array<{
		id: string;
		slot: number;
		cardInstance: {
			id: string;
			serialNumber: string;
			definition: CardDefinition;
		};
	}>;
};

function avatar(player: PublicPlayer) {
	return player.avatarUrl ? <img src={player.avatarUrl} alt="" /> : player.username.slice(0, 1).toUpperCase();
}

export function PublicProfilePage() {
	const { username } = useParams({ strict: false }) as { username: string };
	const [detailCard, setDetailCard] = useState<CardDefinition | null>(null);
	const query = useQuery({
		queryKey: ["public-profile", username],
		queryFn: () => api<PublicPlayer>(`/user/${encodeURIComponent(username)}`),
	});
	const player = query.data;
	const guild = player?.guildMemberships[0]?.guild;

	if (query.isLoading) {
		return (
			<div className="page friend-profile-page public-profile-page">
				<Panel>Chargement du profil…</Panel>
			</div>
		);
	}
	if (query.isError || !player) {
		return (
			<div className="page friend-profile-page public-profile-page">
				<Panel>
					<p className="form-error">{query.error?.message ?? "Profil indisponible."}</p>
				</Panel>
			</div>
		);
	}

	const played = player.wins + player.losses;
	const winRate = played ? Math.round(player.winRatio * 100) : 0;

	return (
		<div className="page friend-profile-page public-profile-page">
			<Link to="/market" className="friend-profile-back">
				<Users size={15} /> Retour au marché
			</Link>

			<header className="friend-profile-hero public-profile-hero">
				<span className="friend-profile-avatar">{avatar(player)}</span>
				<div>
					<span className="eyebrow">PROFIL JOUEUR</span>
					<h1>@{player.username}</h1>
					<p>
						Niveau {player.level} · membre depuis {new Date(player.createdAt).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}
					</p>
				</div>
				{player.role === "VIP" && (
					<span className="friend-vip">
						<Crown size={16} /> VIP
					</span>
				)}
				{player.role === "ADMIN" && (
					<span className="friend-vip">
						<ShieldCheck size={16} /> Admin
					</span>
				)}
				<ReportAction targetType="PROFILE" targetId={player.id} className="profile-report-action" />
			</header>

			<div className="friend-profile-stats">
				<article>
					<strong>{player.collection.copies}</strong>
					<span>Cartes au total</span>
				</article>
				<article>
					<strong>{player.collection.discovered}</strong>
					<span>Cartes différentes</span>
				</article>
				<article>
					<strong>{player.wins}</strong>
					<span>Victoires</span>
				</article>
				<article>
					<strong>{played ? `${winRate}%` : "—"}</strong>
					<span>Taux de victoire</span>
				</article>
				<article>
					<strong>{guild ? `[${guild.tag}]` : "—"}</strong>
					<span>{guild?.name ?? "Sans guilde"}</span>
				</article>
			</div>

			<section className="friend-showcase public-showcase">
				<div className="section-heading">
					<div>
						<span className="eyebrow">VITRINE</span>
						<h2>Ses cartes en vedette</h2>
					</div>
					<span className="public-profile-level">
						<Swords size={15} /> Niveau {player.level}
					</span>
				</div>
				<div className="friend-showcase-row">
					{player.showcase.map((slot) => (
						<div key={slot.id} className="showcase-card">
							<span>#{slot.slot + 1}</span>
							<WikiCard card={slot.cardInstance.definition} compact onClick={() => setDetailCard(slot.cardInstance.definition)} />
						</div>
					))}
					{Array.from({ length: Math.max(0, 5 - player.showcase.length) }).map((_, index) => (
						<div className="showcase-placeholder" key={index}>
							<Sparkles size={24} />
							<span>Emplacement libre</span>
						</div>
					))}
				</div>
			</section>
			<CardDetailModal card={detailCard} onClose={() => setDetailCard(null)} contextLabel={`Vitrine de @${player.username}`} />
		</div>
	);
}
