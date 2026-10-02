import { useQuery } from "@tanstack/react-query";
import { Crown, Gift, Medal, Shield, ShoppingBag, Swords, Trophy, UserRound, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../lib/api";
import type { CardDefinition } from "../lib/types";
import { CardDetailModal } from "../components/CardDetailModal";
import { WikiCard } from "../components/WikiCard";
import { Modal, Panel, Tabs } from "../components/ui";

interface PlayerRow {
	id: string;
	username: string;
	avatarUrl: string | null;
	role: string;
	level: number;
	xp: number;
	wins: number;
	losses: number;
}
interface GuildScore {
	victoryPoints: number;
	victoryCount: number;
	salePoints: number;
	saleCount: number;
	communityPoints: number;
	communityCount: number;
	questPoints: number;
	totalPoints: number;
}
interface GuildRow {
	id: string;
	name: string;
	tag: string;
	logoUrl: string | null;
	level: number;
	xp: number;
	power: number;
	_count: { members: number };
	weeklyScore: GuildScore;
}
interface LeaderboardPayload {
	players: PlayerRow[];
	guilds: GuildRow[];
	guildPeriod: { key: string; startsAt: string; endsAt: string; rewardPacksPerMember: number };
}
interface PublicProfile {
	id: string;
	username: string;
	avatarUrl: string | null;
	role: string;
	level: number;
	xp: number;
	wins: number;
	losses: number;
	createdAt: string;
	collection: { copies: number; discovered: number };
	guildMemberships: Array<{ role: string; guild: { name: string; tag: string; logoUrl: string | null } }>;
	showcase: Array<{
		id: string;
		slot: number;
		cardInstance: { id: string; serialNumber: string; definition: CardDefinition };
	}>;
}

function PlayerAvatar({ player, large = false }: { player: Pick<PlayerRow, "username" | "avatarUrl">; large?: boolean }) {
	return (
		<span className={`leader-avatar ${large ? "large" : ""} ${player.avatarUrl ? "has-image" : ""}`}>
			{player.avatarUrl ? <img src={player.avatarUrl} alt="" /> : <UserRound size={large ? 28 : 18} />}
		</span>
	);
}

function GuildAvatar({ guild, large = false }: { guild: Pick<GuildRow, "tag" | "logoUrl">; large?: boolean }) {
	return (
		<span className={`leader-avatar guild ${large ? "large" : ""} ${guild.logoUrl ? "has-image" : ""}`}>
			{guild.logoUrl ? <img src={guild.logoUrl} alt="" /> : <Shield size={large ? 28 : 18} />}
		</span>
	);
}

export function LeaderboardPage() {
	const [tab, setTab] = useState<"players" | "guilds">("players");
	const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null);
	const [detailCard, setDetailCard] = useState<CardDefinition | null>(null);
	const q = useQuery({ queryKey: ["leaderboard"], queryFn: () => api<LeaderboardPayload>("/leaderboard") });
	const profile = useQuery({
		queryKey: ["leaderboard-player-profile", selectedPlayer],
		queryFn: () => api<PublicProfile>(`/user/${encodeURIComponent(selectedPlayer!)}`),
		enabled: Boolean(selectedPlayer),
	});
	const rows = useMemo(() => (tab === "players" ? q.data?.players : q.data?.guilds) ?? [], [q.data, tab]);
	const podium = rows.slice(0, 3);
	const rest = rows.slice(3);
	const periodEnd = q.data?.guildPeriod ? new Date(q.data.guildPeriod.endsAt) : null;

	return (
		<div className="page leaderboard-page leaderboard-rework">
			<header className="page-header">
				<div>
					<span className="eyebrow">CLASSEMENT WIKICARD</span>
					<h1>Leaderboard</h1>
					<p>
						{tab === "players"
							? "Classement personnel par victoires, puis par expérience. Touchez un joueur pour ouvrir son profil."
							: `Classement hebdomadaire des guildes par points collectifs. La première guilde reçoit ${q.data?.guildPeriod.rewardPacksPerMember ?? 20} packs par membre une seule fois.`}
					</p>
				</div>
				<div className="leaderboard-trophy">
					<Trophy />
				</div>
			</header>

			<div className="leaderboard-switch">
				<Tabs
					value={tab}
					onChange={(value) => setTab(value as "players" | "guilds")}
					items={[
						{ value: "players", label: "Joueurs" },
						{ value: "guilds", label: "Guildes" },
					]}
				/>
				<span>
					{rows.length} classé{rows.length > 1 ? "s" : ""}
					{tab === "guilds" && periodEnd ? ` · reset ${periodEnd.toLocaleDateString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
				</span>
			</div>

			{q.isPending && <Panel>Chargement du classement…</Panel>}
			{q.isError && (
				<Panel>
					<p className="form-error">{q.error.message}</p>
				</Panel>
			)}

			{podium.length > 0 && (
				<section className="leader-podium" aria-label="Podium">
					{podium.map((row: PlayerRow | GuildRow, index) => {
						const rank = index + 1;
						if (tab === "players") {
							const player = row as PlayerRow;
							return (
								<button type="button" className={`podium-card place-${rank}`} data-rank={rank} key={player.id} onClick={() => setSelectedPlayer(player.username)}>
									<span className="podium-rank">{rank === 1 ? <Crown /> : <Medal />}</span>
									<PlayerAvatar player={player} large />
									<div>
										<strong>@{player.username}</strong>
										<small>
											Niveau {player.level} · {player.wins} V / {player.losses} D
										</small>
									</div>
									<b>{player.wins} victoires</b>
									<span className="leader-open-profile">Voir le profil</span>
								</button>
							);
						}
						const guild = row as GuildRow;
						return (
							<article className={`podium-card place-${rank}`} data-rank={rank} key={guild.id}>
								<span className="podium-rank">{rank === 1 ? <Crown /> : <Medal />}</span>
								<GuildAvatar guild={guild} large />
								<div>
									<strong>
										[{guild.tag}] {guild.name}
									</strong>
									<small>
										{guild._count.members} membres · niveau {guild.level}
									</small>
								</div>
								<b>{guild.weeklyScore.totalPoints.toLocaleString("fr-FR")} pts</b>
								<div className="guild-score-mini">
									<span>
										<Swords size={12} /> {guild.weeklyScore.victoryPoints}
									</span>
									<span>
										<ShoppingBag size={12} /> {guild.weeklyScore.salePoints}
									</span>
									<span>
										<Gift size={12} /> {guild.weeklyScore.communityPoints}
									</span>
								</div>
							</article>
						);
					})}
				</section>
			)}

			<section className="leader-list">
				<div className="leader-list-head">
					<span>Rang</span>
					<span>{tab === "players" ? "Joueur" : "Guilde"}</span>
					<span>{tab === "players" ? "Bilan" : "Membres"}</span>
					<span>{tab === "players" ? "XP" : "Points semaine"}</span>
				</div>
				{rest.map((row: PlayerRow | GuildRow, index) => {
					const rank = index + 4;
					if (tab === "players") {
						const player = row as PlayerRow;
						return (
							<button type="button" className="leader-list-row player-row" key={player.id} onClick={() => setSelectedPlayer(player.username)}>
								<strong>#{rank}</strong>
								<div className="leader-identity">
									<PlayerAvatar player={player} />
									<div>
										<b>@{player.username}</b>
										<small>Niveau {player.level} · voir le profil</small>
									</div>
								</div>
								<span className="leader-stat">
									<Trophy size={15} /> {player.wins} <small>/ {player.losses} déf.</small>
								</span>
								<b>{player.xp.toLocaleString("fr-FR")} XP</b>
							</button>
						);
					}
					const guild = row as GuildRow;
					return (
						<div className="leader-list-row" key={guild.id}>
							<strong>#{rank}</strong>
							<div className="leader-identity">
								<GuildAvatar guild={guild} />
								<div>
									<b>
										[{guild.tag}] {guild.name}
									</b>
									<small>
										Niveau {guild.level} · {Math.round(guild.power)} puissance
									</small>
								</div>
							</div>
							<span className="leader-stat">
								<Users size={15} /> {guild._count.members}
							</span>
							<div className="leader-guild-points">
								<b>{guild.weeklyScore.totalPoints.toLocaleString("fr-FR")} pts</b>
								<small>
									{guild.weeklyScore.victoryPoints} combat · {guild.weeklyScore.salePoints} vente · {guild.weeklyScore.communityPoints} entraide ·{" "}
									{guild.weeklyScore.questPoints} quêtes
								</small>
							</div>
						</div>
					);
				})}
				{rows.length === 0 && !q.isPending && <Panel>Aucun classement disponible pour le moment.</Panel>}
			</section>

			<Modal
				open={Boolean(selectedPlayer)}
				onClose={() => setSelectedPlayer(null)}
				title={selectedPlayer ? `Profil de @${selectedPlayer}` : "Profil"}
				className="leader-profile-modal">
				{profile.isPending && <p>Chargement du profil…</p>}
				{profile.isError && <p className="form-error">{profile.error.message}</p>}
				{profile.data && (
					<div className="leader-profile">
						<div className="leader-profile-hero">
							<PlayerAvatar player={profile.data} large />
							<div>
								<span className="eyebrow">
									{profile.data.guildMemberships[0]
										? `[${profile.data.guildMemberships[0].guild.tag}] ${profile.data.guildMemberships[0].guild.name}`
										: "SANS GUILDE"}
								</span>
								<h2>@{profile.data.username}</h2>
								<p>
									Niveau {profile.data.level} · {profile.data.xp.toLocaleString("fr-FR")} XP
								</p>
							</div>
						</div>
						<div className="leader-profile-stats">
							<span>
								<Trophy size={17} />
								<b>{profile.data.wins}</b>
								<small>Victoires</small>
							</span>
							<span>
								<Swords size={17} />
								<b>{profile.data.losses}</b>
								<small>Défaites</small>
							</span>
							<span>
								<Crown size={17} />
								<b>{profile.data.collection.discovered}</b>
								<small>Cartes découvertes</small>
							</span>
							<span>
								<Shield size={17} />
								<b>{profile.data.collection.copies}</b>
								<small>Cartes au total</small>
							</span>
						</div>
						<section className="leader-profile-showcase">
							<div className="leader-profile-showcase-head">
								<div>
									<span className="eyebrow">VITRINE</span>
									<strong>Ses cartes en vedette</strong>
								</div>
								<small>{profile.data.showcase.length}/5</small>
							</div>
							<div className="friend-showcase-row leader-profile-showcase-grid">
								{profile.data.showcase.map((slot) => (
									<div key={slot.id} className="showcase-card">
										<span>#{slot.slot + 1}</span>
										<WikiCard card={slot.cardInstance.definition} compact onClick={() => setDetailCard(slot.cardInstance.definition)} />
									</div>
								))}
								{Array.from({ length: Math.max(0, 5 - profile.data.showcase.length) }).map((_, index) => (
									<div className="showcase-placeholder" key={`leader-showcase-empty-${index}`}>
										<UserRound size={22} />
										<span>Emplacement libre</span>
									</div>
								))}
							</div>
						</section>
					</div>
				)}
			</Modal>
			<CardDetailModal card={detailCard} onClose={() => setDetailCard(null)} contextLabel={selectedPlayer ? `Vitrine de @${selectedPlayer}` : "Vitrine du classement"} />
		</div>
	);
}
