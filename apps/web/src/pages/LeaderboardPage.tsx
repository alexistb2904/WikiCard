import { useQuery } from "@tanstack/react-query";
import { Crown, Medal, Trophy } from "lucide-react";
import { api } from "../lib/api";
import { Panel, Tabs } from "../components/ui";
import { useState } from "react";

export function LeaderboardPage() {
	const [tab, setTab] = useState("players");
	const q = useQuery({ queryKey: ["leaderboard"], queryFn: () => api<any>("/leaderboard") });
	const rows = tab === "players" ? q.data?.players : q.data?.guilds;
	return (
		<div className="page leaderboard-page">
			<header className="page-header">
				<div>
					<span className="eyebrow">CLASSEMENT MONDIAL</span>
					<h1>Leaderboard</h1>
				</div>
				<Trophy />
			</header>
			<Tabs
				value={tab}
				onChange={setTab}
				items={[
					{ value: "players", label: "Joueurs" },
					{ value: "guilds", label: "Guildes" },
				]}
			/>
			<Panel className="leaderboard-table">
				{rows?.map((row: any, i: number) => (
					<div className={`leader-row ${i < 3 ? "podium" : ""}`} key={row.username ?? row.tag}>
						<span className="rank">{i === 0 ? <Crown /> : i < 3 ? <Medal /> : `#${i + 1}`}</span>
						<div className="leader-avatar">{(row.username ?? row.tag).slice(0, 1)}</div>
						<div className="leader-name">
							<b>{row.username ?? `[${row.tag}] ${row.name}`}</b>
							<small>{tab === "players" ? `Niveau ${row.level}` : `${row._count.members} membres`}</small>
						</div>
						<strong>{tab === "players" ? `${row.wins} victoires` : Math.round(row.power)}</strong>
					</div>
				))}
			</Panel>
		</div>
	);
}
