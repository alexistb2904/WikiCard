import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Check, Clock3, Crown, Eye, Shield, Sparkles, Swords, Trophy, UserRound, X } from "lucide-react";
import { api } from "../lib/api";
import { BACKGROUND_RESYNC_MS, getRealtimeSocket } from "../lib/realtime";
import type { CardDefinition } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
import { CardDetailModal } from "../components/CardDetailModal";
import { Button, Panel } from "../components/ui";
import { playTone } from "../stores/audio";
import { ArenaBattlePage } from "../features/battle-arena/ArenaBattlePage";

const ROUND_RULES = [
	{ key: "ASSAULT", label: "Assaut", description: "L’attaque pèse très lourd.", icon: Swords, stat: "ATK" },
	{ key: "FORTRESS", label: "Forteresse", description: "La défense fait la différence.", icon: Shield, stat: "DEF" },
	{ key: "POWER", label: "Puissance", description: "La puissance brute domine.", icon: Sparkles, stat: "PWR" },
	{ key: "TACTIC", label: "Tactique", description: "Attaque et défense doivent être équilibrées.", icon: Crown, stat: "ATK + DEF" },
	{ key: "FINAL", label: "Final", description: "Toutes les statistiques comptent.", icon: Trophy, stat: "TOUT" },
] as const;

function roundSignal(card: CardDefinition, ruleKey: (typeof ROUND_RULES)[number]["key"]) {
	if (ruleKey === "ASSAULT") return { label: "ATK clé", value: card.attack };
	if (ruleKey === "FORTRESS") return { label: "DEF clé", value: card.defense };
	if (ruleKey === "POWER") return { label: "PWR clé", value: card.power };
	if (ruleKey === "TACTIC") return { label: "ATK + DEF", value: card.attack + card.defense };
	return { label: "Total stats", value: card.attack + card.defense + card.power };
}

function BattleShowcase({ user, onClose }: { user: any; onClose(): void }) {
	const slots = user?.showcaseSlots ?? [];
	const [detailCard, setDetailCard] = useState<CardDefinition | null>(null);
	return (
		<>
			<section className="battle-showcase-popover" aria-label={`Vitrine de ${user?.username ?? "l’adversaire"}`}>
				<header>
					<div>
						<span className="eyebrow">VITRINE JOUEUR</span>
						<strong>@{user?.username}</strong>
						<small>
							Niv. {user?.level ?? 1} · {user?.wins ?? 0} victoire{user?.wins === 1 ? "" : "s"}
						</small>
					</div>
					<button type="button" onClick={onClose} aria-label="Fermer la vitrine">
						<X size={15} />
					</button>
				</header>
				{slots.length ? (
					<div className="battle-showcase-grid">
						{slots.map((slot: any) => (
							<div className="battle-showcase-card" key={slot.id}>
								<span>#{slot.slot + 1}</span>
								<WikiCard card={slot.cardInstance.definition} compact onClick={() => setDetailCard(slot.cardInstance.definition)} />
							</div>
						))}
					</div>
				) : (
					<div className="battle-showcase-empty">
						<UserRound size={20} />
						<b>Vitrine vide</b>
						<span>Ce joueur n’a pas encore choisi ses cartes en vedette.</span>
					</div>
				)}
			</section>
			<CardDetailModal card={detailCard} onClose={() => setDetailCard(null)} contextLabel={`Vitrine de @${user?.username ?? "joueur"}`} />
		</>
	);
}

function BattlePlayerSide({
	label,
	user,
	score,
	winner,
	isSelf,
	showcaseOpen,
	onOpen,
	onClose,
}: {
	label: string;
	user: any;
	score: number;
	winner: boolean;
	isSelf: boolean;
	showcaseOpen: boolean;
	onOpen(): void;
	onClose(): void;
}) {
	const avatar = user?.avatarUrl;
	const identity = (
		<>
			<span className="battle-player-avatar">{avatar ? <img src={avatar} alt="" /> : (user?.username?.slice(0, 1).toUpperCase() ?? "?")}</span>
			<span className="battle-player-copy">
				<b>@{user?.username}</b>
				<small>{isSelf ? "VOUS" : `NIV. ${user?.level ?? 1}`}</small>
			</span>
			{!isSelf && <Eye className="battle-player-eye" size={15} />}
		</>
	);

	return (
		<div className={`battle-player-side ${winner ? "winner" : ""} ${isSelf ? "is-self" : "is-opponent"}`} onMouseLeave={!isSelf ? onClose : undefined}>
			<span className="battle-player-role">{label}</span>
			<div className="battle-player-main">
				{isSelf ? (
					<div className="battle-player-identity">{identity}</div>
				) : (
					<button
						type="button"
						className="battle-player-profile-trigger"
						onMouseEnter={onOpen}
						onFocus={onOpen}
						onClick={onOpen}
						aria-expanded={showcaseOpen}
						aria-label={`Voir la vitrine de ${user?.username}`}>
						{identity}
					</button>
				)}
				<strong className="battle-player-score">{score}</strong>
			</div>
			{!isSelf && showcaseOpen && <BattleShowcase user={user} onClose={onClose} />}
		</div>
	);
}

export function BattleDetailPage() {
	const { id } = useParams({ strict: false }) as { id: string };
	const qc = useQueryClient();
	const [showcaseOpen, setShowcaseOpen] = useState<"challenger" | "opponent" | null>(null);
	const me = useQuery({ queryKey: ["me"], queryFn: () => api<any>("/me") });
	const battle = useQuery({ queryKey: ["battle", id], queryFn: () => api<any>(`/battles/${id}`), refetchInterval: BACKGROUND_RESYNC_MS, refetchOnWindowFocus: true });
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
		const socket = getRealtimeSocket();
		const joinBattle = () => socket.emit("battle:join", id);
		const onBattleUpdate = () => void qc.invalidateQueries({ queryKey: ["battle", id] });
		if (socket.connected) joinBattle();
		socket.on("connect", joinBattle);
		socket.on("battle:update", onBattleUpdate);
		return () => {
			socket.off("connect", joinBattle);
			socket.off("battle:update", onBattleUpdate);
			if (socket.connected) socket.emit("battle:leave", id);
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
			await qc.invalidateQueries({ queryKey: ["battle", id] });
		},
	});

	function playCard(cardInstanceId: string) {
		if (play.isPending) return;
		playTone("cardPlay");
		play.mutate(cardInstanceId);
	}
	if (data?.battleEngineVersion === "arena-v1" && data.status !== "PENDING" && me.data?.id) {
		return <ArenaBattlePage battle={data} ownId={me.data.id} />;
	}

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
	const challengerIsSelf = data.challengerId === me.data?.id;
	const opponentIsSelf = data.opponentId === me.data?.id;
	const resultState = !data.winnerId ? "draw" : !me.data?.id ? "pending" : data.winnerId === me.data.id ? "win" : "loss";
	const resultTitle = resultState === "win" ? "Vous avez gagné !" : resultState === "loss" ? "Vous avez perdu" : resultState === "draw" ? "Égalité parfaite" : "Combat terminé";

	return (
		<div className="page battle-detail-page">
			<header className={`battle-scoreboard ${showcaseOpen ? "showcase-open" : ""}`} aria-label="Tableau de score">
				<BattlePlayerSide
					label={challengerIsSelf ? "VOTRE CAMP" : "CHALLENGER"}
					user={data.challenger}
					score={data.challengerScore}
					winner={data.winnerId === data.challengerId}
					isSelf={challengerIsSelf}
					showcaseOpen={showcaseOpen === "challenger"}
					onOpen={() => setShowcaseOpen("challenger")}
					onClose={() => setShowcaseOpen(null)}
				/>
				<div className="battle-scoreboard-center">
					<span className="battle-versus-icon">
						<Swords size={20} />
					</span>
					<small>{data.status === "ACTIVE" ? `MANCHE ${nextRound}/5` : data.status === "COMPLETED" ? "TERMINÉ" : data.status}</small>
					<b>VS</b>
				</div>
				<BattlePlayerSide
					label={opponentIsSelf ? "VOTRE CAMP" : "ADVERSAIRE"}
					user={data.opponent}
					score={data.opponentScore}
					winner={data.winnerId === data.opponentId}
					isSelf={opponentIsSelf}
					showcaseOpen={showcaseOpen === "opponent"}
					onOpen={() => setShowcaseOpen("opponent")}
					onClose={() => setShowcaseOpen(null)}
				/>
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
							?.filter((deck) => deck.cardCount === 5)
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
				<section className="battle-arena">
					<div className="battle-arena-top">
						<section className="battle-rule-card">
							<div className="battle-rule-icon">
								<RuleIcon />
							</div>
							<div>
								<span className="eyebrow">RÈGLE DE LA MANCHE {nextRound}</span>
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
					</div>

					<div className="battle-hand-heading">
						<div>
							<span className="eyebrow">VOTRE MAIN</span>
							<h2>Choisissez votre carte</h2>
						</div>
						<span>{5 - used.size / 2 > 0 ? "Une carte ne peut être jouée qu’une fois" : "Dernière manche"}</span>
					</div>

					<div className="battle-hand">
						{own.deck.cards.map((entry: any) => {
							const wasUsed = used.has(entry.cardInstance.id);
							const isLocked = data.pendingActionCardId === entry.cardInstance.id;
							const canPlay = !wasUsed && !actionLocked && !play.isPending;
							return (
								<div className={`battle-hand-card ${wasUsed ? "used" : ""} ${isLocked ? "locked" : ""}`} key={entry.id}>
									<div className="battle-card-slot">
										<span>{String(entry.slot + 1).padStart(2, "0")}</span>
										{isLocked ? <b>CHOIX DU TOUR</b> : wasUsed ? <b>JOUÉE</b> : <small>DISPONIBLE</small>}
									</div>
									<WikiCard card={entry.cardInstance.definition} compact {...(canPlay ? { onClick: () => playCard(entry.cardInstance.id) } : {})} />
									{!wasUsed && (() => {
										const signal = roundSignal(entry.cardInstance.definition, rule.key);
										return (
											<div className="battle-card-signal" aria-label={`${signal.label} : ${signal.value}`}>
												<span>{signal.label}</span>
												<strong>{signal.value.toLocaleString("fr-FR")}</strong>
											</div>
										);
									})()}
									<button type="button" className="battle-play-card-button" disabled={!canPlay} onClick={() => canPlay && playCard(entry.cardInstance.id)}>
										{wasUsed ? (
											<>
												<Check size={15} /> Déjà jouée
											</>
										) : isLocked ? (
											<>
												<Clock3 size={15} /> En attente…
											</>
										) : (
											<>
												<Swords size={15} /> Jouer cette carte
											</>
										)}
									</button>
								</div>
							);
						})}
					</div>
					{play.isError && (
						<Panel className="battle-action-error">
							<p className="form-error">{play.error.message}</p>
						</Panel>
					)}
				</section>
			)}

			{data.status === "COMPLETED" && (
				<Panel className={`battle-result battle-result-${resultState}`}>
					<span className="battle-result-trophy">{resultState === "loss" ? <Swords /> : <Trophy />}</span>
					<span className="eyebrow">COMBAT TERMINÉ</span>
					<h2>{resultTitle}</h2>
					<p>
						Score final : <strong>{data.challengerScore}</strong> - <strong>{data.opponentScore}</strong>
					</p>
					{data.winnerId === me.data?.id && <b>+50 XP</b>}
					{data.winnerId && data.winnerId !== me.data?.id && <b>+15 XP</b>}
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
						const wonByMe = turn?.result?.winnerId && turn.result.winnerId === me.data?.id;
						return (
							<article
								className={`battle-round-summary ${turn ? "resolved" : ""} ${data.status === "ACTIVE" && index === data.turns.length ? "current" : ""}`}
								key={roundRule.key}>
								<div>
									<span>{String(index + 1).padStart(2, "0")}</span>
									<Icon size={16} />
								</div>
								<b>{turn?.result?.ruleLabel ?? roundRule.label}</b>
								{turn ? (
									<>
										<strong>
											{turn.result.firstScore} - {turn.result.secondScore}
										</strong>
										<small>{!turn.result.winnerId ? "Égalité" : wonByMe ? "Manche gagnée" : "Manche perdue"}</small>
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
