import { useQuery } from "@tanstack/react-query";
import { Crown, Medal, Shield, Trophy, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../lib/api";
import { Panel, Tabs } from "../components/ui";

interface PlayerRow {
	username: string;
	avatarUrl: string | null;
	role: string;
	level: number;
	xp: number;
	wins: number;
	losses: number;
}
interface GuildRow {
	name: string;
	tag: string;
	logoUrl: string | null;
	level: number;
	xp: number;
	power: number;
	_count: { members: number };
}

export function LeaderboardPage() {
	const [tab, setTab] = useState<"players" | "guilds">("players");
	const q = useQuery({ queryKey: ["leaderboard"], queryFn: () => api<{ players: PlayerRow[]; guilds: GuildRow[] }>("/leaderboard") });
	const rows = useMemo(() => (tab === "players" ? q.data?.players : q.data?.guilds) ?? [], [q.data, tab]);
	const podium = rows.slice(0, 3);
	const rest = rows.slice(3);

	return (
		<div className="page leaderboard-page leaderboard-rework">
			<header className="page-header">
				<div>
					<span className="eyebrow">CLASSEMENT WIKICARD</span>
					<h1>Leaderboard</h1>
					<p>{tab === "players" ? "Les joueurs sont classés par victoires, puis par expérience." : "Les guildes sont classées par puissance collective."}</p>
				</div>
				<div className="leaderboard-trophy"><Trophy /></div>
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
				<span>{rows.length} classé{rows.length > 1 ? "s" : ""}</span>
			</div>

			{q.isPending && <Panel>Chargement du classement…</Panel>}
			{q.isError && <Panel><p className="form-error">{q.error.message}</p></Panel>}

			{podium.length > 0 && (
				<section className="leader-podium" aria-label="Podium">
					{podium.map((row: PlayerRow | GuildRow, index) => {
						const isPlayer = tab === "players";
						const name = isPlayer ? (row as PlayerRow).username : `[${(row as GuildRow).tag}] ${(row as GuildRow).name}`;
						const sub = isPlayer
							? `Niveau ${(row as PlayerRow).level} · ${(row as PlayerRow).wins} V / ${(row as PlayerRow).losses} D`
							: `${(row as GuildRow)._count.members} membres · niv. ${(row as GuildRow).level}`;
						const score = isPlayer ? `${(row as PlayerRow).wins} victoires` : `${Math.round((row as GuildRow).power)} puissance`;
						return (
							<article className={`podium-card place-${index + 1}`} key={isPlayer ? (row as PlayerRow).username : (row as GuildRow).tag}>
								<span className="podium-rank">{index === 0 ? <Crown /> : <Medal />}</span>
								<div className="podium-avatar">{name.replace("[", "").slice(0, 1).toUpperCase()}</div>
								<div>
									<strong>{name}</strong>
									<small>{sub}</small>
								</div>
								<b>{score}</b>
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
					<span>{tab === "players" ? "XP" : "Puissance"}</span>
				</div>
				{rest.map((row: PlayerRow | GuildRow, index) => {
					const rank = index + 4;
					if (tab === "players") {
						const player = row as PlayerRow;
						return (
							<div className="leader-list-row" key={player.username}>
								<strong>#{rank}</strong>
								<div className="leader-identity"><span>{player.username.slice(0, 1).toUpperCase()}</span><div><b>{player.username}</b><small>Niveau {player.level}</small></div></div>
								<span className="leader-stat"><Trophy size={15} /> {player.wins} <small>/ {player.losses} déf.</small></span>
								<b>{player.xp.toLocaleString("fr-FR")} XP</b>
							</div>
						);
					}
					const guild = row as GuildRow;
					return (
						<div className="leader-list-row" key={guild.tag}>
							<strong>#{rank}</strong>
							<div className="leader-identity"><span><Shield size={15} /></span><div><b>[{guild.tag}] {guild.name}</b><small>Niveau {guild.level}</small></div></div>
							<span className="leader-stat"><Users size={15} /> {guild._count.members}</span>
							<b>{Math.round(guild.power).toLocaleString("fr-FR")}</b>
						</div>
					);
				})}
				{rows.length === 0 && !q.isPending && <Panel>Aucun classement disponible pour le moment.</Panel>}
			</section>
		</div>
	);
}
