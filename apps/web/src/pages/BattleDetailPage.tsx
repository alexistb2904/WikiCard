import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { io } from "socket.io-client";
import { Check, Clock3, Swords, Trophy } from "lucide-react";
import { api, SOCKET_URL } from "../lib/api";
import { WikiCard } from "../components/WikiCard";
import { Button, Panel } from "../components/ui";
import { playTone } from "../stores/audio";

export function BattleDetailPage() {
	const { id } = useParams({ strict: false }) as { id: string };
	const qc = useQueryClient();
	const me = useQuery({ queryKey: ["me"], queryFn: () => api<any>("/me") });
	const battle = useQuery({ queryKey: ["battle", id], queryFn: () => api<any>(`/battles/${id}`), refetchInterval: 5000 });
	const accept = useMutation({
		mutationFn: (deckId: string) => api(`/battles/${id}/accept`, { method: "POST", body: JSON.stringify({ deckId }) }),
		onSuccess: () => {
			playTone("battle");
			return qc.invalidateQueries({ queryKey: ["battle", id] });
		},
	});
	const decks = useQuery({ queryKey: ["decks"], queryFn: () => api<any[]>("/decks") });
	useEffect(() => {
		const socket = io(SOCKET_URL, { withCredentials: true });
		socket.emit("battle:join", id);
		socket.on("battle:update", () => qc.invalidateQueries({ queryKey: ["battle", id] }));
		return () => {
			socket.disconnect();
		};
	}, [id, qc]);
	const data = battle.data;
	const own = useMemo(() => data?.players?.find((p: any) => p.userId === me.data?.id), [data, me.data]);
	const used = new Set<string>();
	data?.turns?.forEach((t: any) => Object.values(t.actions as Record<string, string>).forEach((v) => used.add(v)));
	const play = useMutation({
		mutationFn: (cardInstanceId: string) => api(`/battles/${id}/actions`, { method: "POST", body: JSON.stringify({ cardInstanceId }) }),
		onSuccess: () => {
			playTone("battle");
			return qc.invalidateQueries({ queryKey: ["battle", id] });
		},
	});
	if (!data)
		return (
			<div className="page">
				<Panel>Chargement du duel…</Panel>
			</div>
		);
	const needsAccept = data.status === "PENDING" && data.opponentId === me.data?.id;
	return (
		<div className="page">
			<header className="battle-arena-head">
				<div>
					<span>@{data.challenger.username}</span>
					<strong>{data.challengerScore}</strong>
				</div>
				<Swords />
				<div>
					<strong>{data.opponentScore}</strong>
					<span>@{data.opponent.username}</span>
				</div>
			</header>
			{needsAccept && (
				<Panel className="accept-battle">
					<h2>Accepter ce défi</h2>
					<p>Choisissez un deck complet de 5 cartes.</p>
					<div className="deck-choices">
						{decks.data
							?.filter((d) => d.cards.length === 5)
							.map((d) => (
								<Button key={d.id} onClick={() => accept.mutate(d.id)}>
									{d.name}
								</Button>
							))}
					</div>
				</Panel>
			)}
			{data.status === "ACTIVE" && own?.deck?.cards && (
				<>
					<div className="turn-banner">
						<Clock3 />
						Tour {data.turns.length + 1}/5 <span>Choisissez une carte. Votre choix devient définitif.</span>
					</div>
					<div className="battle-hand">
						{own.deck.cards.map((entry: any) => (
							<div className={`battle-hand-card ${used.has(entry.cardInstance.id) ? "used" : ""}`} key={entry.id}>
								<WikiCard card={entry.cardInstance.definition} compact />
								<Button disabled={used.has(entry.cardInstance.id) || play.isPending} onClick={() => play.mutate(entry.cardInstance.id)}>
									{used.has(entry.cardInstance.id) ? (
										<>
											<Check />
											Jouée
										</>
									) : (
										"Jouer cette carte"
									)}
								</Button>
							</div>
						))}
					</div>
				</>
			)}
			{data.status === "COMPLETED" && (
				<Panel className="battle-result">
					<Trophy />
					<h2>Duel terminé</h2>
					<p>
						Résultat final : {data.challengerScore} — {data.opponentScore}
					</p>
				</Panel>
			)}
			<section className="turn-history">
				<h2>Manches</h2>
				{data.turns.map((turn: any) => (
					<Panel key={turn.id}>
						<b>Tour {turn.turn}</b>
						<span>
							{turn.result.firstScore} — {turn.result.secondScore}
						</span>
						<small>Dégâts {turn.result.damage}</small>
					</Panel>
				))}
			</section>
		</div>
	);
}
