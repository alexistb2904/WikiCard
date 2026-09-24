import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { io } from "socket.io-client";
import { Check, Clock3, Crown, Shield, Sparkles, Swords, Trophy, X } from "lucide-react";
import { api, SOCKET_URL } from "../lib/api";
import { WikiCard } from "../components/WikiCard";
import { Button, Panel } from "../components/ui";
import { playTone } from "../stores/audio";

const ROUND_RULES = [
	{ key: "ASSAULT", label: "Assaut", description: "L’attaque pèse très lourd.", icon: Swords, stat: "ATK" },
	{ key: "FORTRESS", label: "Forteresse", description: "La défense fait la différence.", icon: Shield, stat: "DEF" },
	{ key: "POWER", label: "Puissance", description: "La puissance brute domine.", icon: Sparkles, stat: "PWR" },
	{ key: "TACTIC", label: "Tactique", description: "Attaque et défense doivent être équilibrées.", icon: Crown, stat: "ATK + DEF" },
	{ key: "FINAL", label: "Final", description: "Toutes les statistiques comptent.", icon: Trophy, stat: "TOUT" },
] as const;

export function BattleDetailPage() {
	const { id } = useParams({ strict: false }) as { id: string };
	const qc = useQueryClient();
	const me = useQuery({ queryKey: ["me"], queryFn: () => api<any>("/me") });
	const battle = useQuery({ queryKey: ["battle", id], queryFn: () => api<any>(`/battles/${id}`), refetchInterval: 2500 });
	const decks = useQuery({ queryKey: ["decks"], queryFn: () => api<any[]>("/decks") });
	const accept = useMutation({
		mutationFn: (deckId: string) => api(`/battles/${id}/accept`, { method: "POST", body: JSON.stringify({ deckId }) }),
		onSuccess: () => {
			playTone("battle");
			return qc.invalidateQueries({ queryKey: ["battle", id] });
		},
	});
	const decline = useMutation({
		mutationFn: () => api(`/battles/${id}/decline`, { method: "POST", body: "{}" }),
		onSuccess: () => qc.invalidateQueries({ queryKey: ["battle", id] }),
	});
	const cancel = useMutation({
		mutationFn: () => api(`/battles/${id}/cancel`, { method: "POST", body: "{}" }),
		onSuccess: () => qc.invalidateQueries({ queryKey: ["battle", id] }),
	});

	useEffect(() => {
		const socket = io(SOCKET_URL, { withCredentials: true });
		socket.emit("battle:join", id);
		socket.on("battle:update", () => qc.invalidateQueries({ queryKey: ["battle", id] }));
		return () => {
			socket.disconnect();
		};
	}, [id, qc]);

	const data = battle.data;
	const own = useMemo(() => data?.players?.find((player: any) => player.userId === me.data?.id), [data, me.data]);
	const used = useMemo(() => {
		const set = new Set<string>();
		data?.turns?.forEach((turn: any) => Object.values(turn.actions as Record<string, string>).forEach((value) => set.add(value)));
		return set;
	}, [data?.turns]);
	const play = useMutation({
		mutationFn: (cardInstanceId: string) => api(`/battles/${id}/actions`, { method: "POST", body: JSON.stringify({ cardInstanceId }) }),
		onSuccess: async () => {
			playTone("battle");
			await qc.invalidateQueries({ queryKey: ["battle", id] });
		},
	});

	if (!data)
		return (
			<div className="page">
				<Panel>Chargement du duel…</Panel>
			</div>
		);

	const needsAccept = data.status === "PENDING" && data.opponentId === me.data?.id;
	const waitingForOpponent = data.status === "PENDING" && data.challengerId === me.data?.id;
	const nextRound = Math.min(5, data.turns.length + 1);
	const rule = ROUND_RULES[nextRound - 1]!;
	const RuleIcon = rule.icon;
	const actionLocked = Boolean(data.pendingActionCardId);
	const winnerName = data.winnerId === data.challengerId ? data.challenger.username : data.winnerId === data.opponentId ? data.opponent.username : null;

	return (
		<div className="page battle-detail-page">
			<header className="battle-scoreboard">
				<div className={data.winnerId === data.challengerId ? "winner" : ""}>
					<span>CHALLENGER</span>
					<h2>@{data.challenger.username}</h2>
					<strong>{data.challengerScore}</strong>
				</div>
				<div className="battle-scoreboard-center">
					<Swords />
					<small>{data.status === "ACTIVE" ? `Tour ${nextRound}/5` : data.status}</small>
					<b>VS</b>
				</div>
				<div className={data.winnerId === data.opponentId ? "winner" : ""}>
					<span>ADVERSAIRE</span>
					<h2>@{data.opponent.username}</h2>
					<strong>{data.opponentScore}</strong>
				</div>
			</header>

			{needsAccept && (
				<Panel className="battle-invite-panel">
					<div>
						<span className="eyebrow">DÉFI REÇU</span>
						<h2>@{data.challenger.username} vous provoque</h2>
						<p>Choisissez un deck complet de cinq cartes. Chaque carte ne pourra être jouée qu’une seule fois.</p>
					</div>
					<div className="deck-choices">
						{decks.data
							?.filter((deck) => deck.cards.length === 5)
							.map((deck) => (
								<Button key={deck.id} disabled={accept.isPending} onClick={() => accept.mutate(deck.id)}>
									{deck.name}
								</Button>
							))}
					</div>
					<div className="battle-invite-actions">
						<button disabled={decline.isPending} onClick={() => decline.mutate()}>
							<X size={16} /> Refuser
						</button>
					</div>
					{accept.isError && <p className="form-error">{accept.error.message}</p>}
					{decline.isError && <p className="form-error">{decline.error.message}</p>}
				</Panel>
			)}

			{waitingForOpponent && (
				<Panel className="battle-wait-panel">
					<Clock3 />
					<div>
						<span className="eyebrow">DÉFI ENVOYÉ</span>
						<h2>En attente de @{data.opponent.username}</h2>
						<p>Le combat commencera dès que votre adversaire aura choisi son deck.</p>
					</div>
					<button disabled={cancel.isPending} onClick={() => cancel.mutate()}>
						Annuler le défi
					</button>
				</Panel>
			)}

			{data.status === "CANCELLED" && (
				<Panel className="battle-wait-panel">
					<X />
					<div>
						<h2>Défi annulé</h2>
						<p>Ce combat n’a pas été joué.</p>
					</div>
				</Panel>
			)}

			{data.status === "ACTIVE" && own?.deck?.cards && (
				<>
					<section className="battle-rule-card">
						<div className="battle-rule-icon">
							<RuleIcon />
						</div>
						<div>
							<span className="eyebrow">RÈGLE DU TOUR {nextRound}</span>
							<h2>{rule.label}</h2>
							<p>{rule.description}</p>
						</div>
						<strong>{rule.stat}</strong>
					</section>

					{actionLocked && (
						<div className="battle-locked-banner">
							<Check />
							<div>
								<b>Carte verrouillée</b>
								<span>Votre choix est envoyé. En attente de l’adversaire…</span>
							</div>
						</div>
					)}

					<div className="battle-hand">
						{own.deck.cards.map((entry: any) => {
							const wasUsed = used.has(entry.cardInstance.id);
							const isLocked = data.pendingActionCardId === entry.cardInstance.id;
							return (
								<div className={`battle-hand-card ${wasUsed ? "used" : ""} ${isLocked ? "locked" : ""}`} key={entry.id}>
									<div className="battle-card-slot">
										<span>{entry.slot + 1}</span>
										{isLocked && <b>CHOIX DU TOUR</b>}
									</div>
									<WikiCard card={entry.cardInstance.definition} compact />
									<Button disabled={wasUsed || actionLocked || play.isPending} onClick={() => play.mutate(entry.cardInstance.id)}>
										{wasUsed ? (
											<>
												<Check /> Jouée
											</>
										) : isLocked ? (
											"En attente…"
										) : (
											"Jouer cette carte"
										)}
									</Button>
								</div>
							);
						})}
					</div>
					{play.isError && (
						<Panel>
							<p className="form-error">{play.error.message}</p>
						</Panel>
					)}
				</>
			)}

			{data.status === "COMPLETED" && (
				<Panel className="battle-result">
					<Trophy />
					<span className="eyebrow">COMBAT TERMINÉ</span>
					<h2>{winnerName ? `Victoire de @${winnerName}` : "Égalité parfaite"}</h2>
					<p>
						Score final : {data.challengerScore} - {data.opponentScore}
					</p>
					{data.winnerId === me.data?.id && <strong>+50 XP</strong>}
					{data.winnerId && data.winnerId !== me.data?.id && <strong>+15 XP</strong>}
				</Panel>
			)}

			<section className="turn-history">
				<div className="section-heading">
					<div>
						<span className="eyebrow">HISTORIQUE</span>
						<h2>Les manches</h2>
					</div>
				</div>
				<div className="battle-round-track">
					{ROUND_RULES.map((roundRule, index) => {
						const turn = data.turns[index];
						const Icon = roundRule.icon;
						return (
							<article
								className={`battle-round-summary ${turn ? "resolved" : ""} ${data.status === "ACTIVE" && index === data.turns.length ? "current" : ""}`}
								key={roundRule.key}>
								<div>
									<span>{index + 1}</span>
									<Icon size={16} />
								</div>
								<b>{turn?.result?.ruleLabel ?? roundRule.label}</b>
								{turn ? (
									<>
										<strong>
											{turn.result.firstScore} - {turn.result.secondScore}
										</strong>
										<small>{turn.result.winnerId ? "Manche remportée" : "Égalité"}</small>
									</>
								) : (
									<small>{roundRule.description}</small>
								)}
							</article>
						);
					})}
				</div>
			</section>
		</div>
	);
}
