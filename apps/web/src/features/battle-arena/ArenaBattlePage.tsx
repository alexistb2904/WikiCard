import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, CheckCircle2, Clock3, Flag, RotateCcw, ShieldCheck, Swords, X } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CardDetailModal } from "../../components/CardDetailModal";
import { WikiCard } from "../../components/WikiCard";
import { api } from "../../lib/api";
import { getRealtimeSocket } from "../../lib/realtime";
import { playTone } from "../../stores/audio";
import { newPlacements } from "./animationDirector";
import { detectArenaQuality, type ArenaQuality } from "./arenaQuality";
import { BattleFallback2D } from "./BattleFallback2D";
import { BattleHud } from "./BattleHud";
import { BattleRulesIntro } from "./BattleRulesIntro";
import { BattleTurnHistory } from "./BattleTurnHistory";
import type { ArenaBattle, FocusChoice, Placement, Zone } from "./types";
import "./arena.css";

const BattleArena3D = lazy(() => import("./BattleArena3D").then((module) => ({ default: module.BattleArena3D })));
const zones: Zone[] = ["LEFT", "CENTER", "RIGHT"];
const zoneLabels: Record<Zone, string> = { LEFT: "Gauche", CENTER: "Centre", RIGHT: "Droite" };
const stats = { attack: "ATK", defense: "DEF", power: "PWR" };
const statNames = { attack: "l’attaque", defense: "la défense", power: "la puissance" };

function actionError(message: string) {
	const value = message.toLowerCase();
	if (value.includes("expired") || value.includes("sequence")) return "Le tour est terminé. Le plateau se synchronise…";
	if (value.includes("locked")) return "Votre choix est déjà verrouillé pour ce tour.";
	if (value.includes("focus")) return "Vous ne pouvez pas utiliser cette action Focus maintenant.";
	if (value.includes("adjacent")) return "Cette carte ne peut être déplacée que vers une zone voisine.";
	if (value.includes("deck") || value.includes("played")) return "Cette carte n'est plus disponible dans votre main.";
	return message;
}

export function ArenaBattlePage({ battle, ownId }: { battle: ArenaBattle; ownId: string }) {
	if (battle.status === "PENDING") return <ArenaPendingLobby battle={battle} ownId={ownId} />;
	return <ArenaActiveBattle battle={battle} ownId={ownId} />;
}

function ArenaPendingLobby({ battle, ownId }: { battle: ArenaBattle; ownId: string }) {
	const qc = useQueryClient();
	const needsAccept = battle.opponentId === ownId;
	const opponentName = battle.challengerId === ownId ? battle.opponent.username : battle.challenger.username;
	const decks = useQuery({ queryKey: ["decks"], queryFn: () => api<any[]>("/decks"), enabled: needsAccept });
	const refresh = useCallback(() => {
		void qc.invalidateQueries({ queryKey: ["battle", battle.id] });
	}, [qc, battle.id]);
	const accept = useMutation({
		mutationFn: (deckId: string) => api(`/battles/${battle.id}/accept`, { method: "POST", body: JSON.stringify({ deckId }) }),
		onSuccess: () => {
			playTone("battle");
			refresh();
		},
	});
	const decline = useMutation({
		mutationFn: () => api(`/battles/${battle.id}/decline`, { method: "POST", body: "{}" }),
		onSuccess: refresh,
	});
	const cancel = useMutation({
		mutationFn: () => api(`/battles/${battle.id}/cancel`, { method: "POST", body: "{}" }),
		onSuccess: refresh,
	});

	return (
		<div className="page arena-page arena-pending-page">
			<BattleHud battle={battle} ownId={ownId} onRefresh={refresh} />
			<section className="arena-pending-lobby">
				<div className="arena-pending-icon">{needsAccept ? <Swords /> : <Clock3 />}</div>
				<span className="arena-pending-kicker">{needsAccept ? "DÉFI REÇU" : "DÉFI ENVOYÉ"}</span>
				<h1>{needsAccept ? `@${opponentName} vous défie` : `En attente de @${opponentName}`}</h1>
				<p>
					{needsAccept
						? "Choisissez un deck complet de 5 cartes. Le briefing des règles commencera juste après votre acceptation."
						: "Votre défi est prêt. Le match commencera dès que votre adversaire aura choisi son deck."}
				</p>

				{needsAccept ? (
					<div className="arena-pending-decks">
						{decks.isLoading && <span>Chargement de vos decks…</span>}
						{decks.data
							?.filter((deck) => deck.cardCount === 5)
							.map((deck) => (
								<button type="button" key={deck.id} disabled={accept.isPending} onClick={() => accept.mutate(deck.id)}>
									<ShieldCheck size={16} />
									<span>
										<b>{deck.name}</b>
										<small>5 cartes · prêt pour l’Arena</small>
									</span>
								</button>
							))}
						{decks.data && !decks.data.some((deck) => deck.cardCount === 5) && <p className="form-error">Aucun deck complet de 5 cartes disponible.</p>}
					</div>
				) : (
					<div className="arena-pending-pulse">
						<span />
						<b>Adversaire en attente de réponse</b>
					</div>
				)}

				<div className="arena-pending-actions">
					{needsAccept ? (
						<button type="button" className="danger" disabled={decline.isPending} onClick={() => decline.mutate()}>
							<X size={15} /> Refuser le défi
						</button>
					) : (
						<button type="button" className="danger" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
							<X size={15} /> Annuler le défi
						</button>
					)}
				</div>
				{accept.isError && <p className="form-error">{accept.error.message}</p>}
				{decline.isError && <p className="form-error">{decline.error.message}</p>}
				{cancel.isError && <p className="form-error">{cancel.error.message}</p>}
			</section>
		</div>
	);
}

function ArenaActiveBattle({ battle, ownId }: { battle: ArenaBattle; ownId: string }) {
	const qc = useQueryClient();
	const [quality, setQuality] = useState<ArenaQuality>(() => detectArenaQuality());
	const [resetViewKey, setResetViewKey] = useState(0);
	const [cardId, setCardId] = useState<string | null>(null);
	const [zone, setZone] = useState<Zone | null>(null);
	const [focus, setFocus] = useState<"NONE" | "BOOST" | "MOVE">("NONE");
	const [moveCardId, setMoveCardId] = useState("");
	const [moveTo, setMoveTo] = useState<Zone>("CENTER");
	const [detailId, setDetailId] = useState<string | null>(null);
	const [animateIds, setAnimateIds] = useState<string[]>([]);
	const [connected, setConnected] = useState(true);
	const [opponentPresent, setOpponentPresent] = useState<boolean | null>(null);
	const [rulesOpen, setRulesOpen] = useState(() => battle.arena.phase === "BRIEFING" && !battle.arena.briefing.ownReady);
	const [confirmOpen, setConfirmOpen] = useState(false);
	const [forfeitOpen, setForfeitOpen] = useState(false);
	const previous = useRef<Placement[] | null>(null);
	const refresh = useCallback(() => {
		void qc.invalidateQueries({ queryKey: ["battle", battle.id] });
	}, [qc, battle.id]);

	useEffect(() => {
		const socket = getRealtimeSocket();
		setConnected(socket.connected);
		const onConnect = () => {
			setConnected(true);
			refresh();
		};
		const onDisconnect = () => setConnected(false);
		const onPresence = (event: { battleId: string; userId: string; connected: boolean }) => {
			if (event.battleId === battle.id && event.userId !== ownId) setOpponentPresent(event.connected);
		};
		socket.on("connect", onConnect);
		socket.on("disconnect", onDisconnect);
		socket.on("battle:presence", onPresence);
		return () => {
			socket.off("connect", onConnect);
			socket.off("disconnect", onDisconnect);
			socket.off("battle:presence", onPresence);
		};
	}, [battle.id, ownId, refresh]);

	useEffect(() => {
		const appeared = newPlacements(previous.current, battle.arena.board);
		setAnimateIds(appeared);
		if (appeared.length) playTone("arenaPlace");
		previous.current = battle.arena.board;
	}, [battle.arena.board]);

	useEffect(() => {
		setCardId(null);
		setZone(null);
		setFocus("NONE");
		setMoveCardId("");
		setConfirmOpen(false);
	}, [battle.arena.turn]);

	useEffect(() => {
		if (battle.arena.phase === "BRIEFING" && !battle.arena.briefing.ownReady) setRulesOpen(true);
	}, [battle.arena.phase, battle.arena.briefing.ownReady]);

	const ownDeck = battle.players.find((player) => player.userId === ownId)?.deck;
	const used = new Set(battle.arena.board.filter((entry) => entry.playerId === ownId).map((entry) => entry.card.id));
	const hand = ownDeck?.cards.filter((entry) => !used.has(entry.cardInstance.id)) ?? [];
	const eligibleMoves = battle.arena.board.filter((entry) => entry.playerId === ownId && entry.playedTurn < battle.arena.turn);
	const movedCard = eligibleMoves.find((entry) => entry.card.id === moveCardId);
	const destinations = movedCard ? zones.filter((candidate) => Math.abs(zones.indexOf(candidate) - zones.indexOf(movedCard.zone)) === 1) : [];
	const selectedFocus: FocusChoice =
		focus === "BOOST" ? { type: "BOOST" } : focus === "MOVE" && moveCardId && destinations.includes(moveTo) ? { type: "MOVE", cardId: moveCardId, to: moveTo } : null;
	const briefing = battle.arena.phase === "BRIEFING";
	const waiting = battle.status !== "ACTIVE" || Boolean(battle.arena.ownAction) || (briefing && !battle.arena.briefing.ownReady);
	const focusReady = focus !== "MOVE" || Boolean(selectedFocus);
	const canConfirmChoice = !waiting && Boolean(cardId) && focusReady && (focus === "NONE" || battle.arena.focus > 0) && !(battle.arena.scoutUsed && focus !== "NONE");

	const ready = useMutation({
		mutationFn: () => api(`/battles/${battle.id}/ready`, { method: "POST", body: "{}" }),
		onSuccess: () => {
			playTone("arenaLock");
			setRulesOpen(false);
			refresh();
		},
	});
	const play = useMutation({
		mutationFn: () =>
			api(`/battles/${battle.id}/actions`, { method: "POST", body: JSON.stringify({ turn: battle.arena.turn, cardInstanceId: cardId, zone, focus: selectedFocus }) }),
		onSuccess: () => {
			playTone("arenaLock");
			setConfirmOpen(false);
			setCardId(null);
			setZone(null);
			refresh();
		},
	});
	const scout = useMutation({
		mutationFn: () => api(`/battles/${battle.id}/scout`, { method: "POST", body: JSON.stringify({ turn: battle.arena.turn }) }),
		onSuccess: () => {
			playTone("arenaChip");
			refresh();
		},
	});
	const forfeit = useMutation({
		mutationFn: () => api(`/battles/${battle.id}/forfeit`, { method: "POST", body: "{}" }),
		onSuccess: () => {
			setForfeitOpen(false);
			refresh();
		},
	});

	const detail = useMemo(
		() =>
			ownDeck?.cards.find((entry) => entry.cardInstance.id === detailId)?.cardInstance.definition ??
			battle.arena.visibleCards.find((entry) => entry.id === detailId)?.definition ??
			null,
		[ownDeck, battle.arena.visibleCards, detailId]
	);
	const selectedCard = hand.find((entry) => entry.cardInstance.id === cardId)?.cardInstance.definition ?? null;
	const ownChallenger = ownId === battle.challengerId;
	const opponentName = ownChallenger ? battle.opponent.username : battle.challenger.username;
	const opponentId = ownChallenger ? battle.opponentId : battle.challengerId;
	const latestResolvedTurn = battle.turns.at(-1);
	const ownAutomatic = Boolean(latestResolvedTurn?.actions?.[ownId]?.automatic);
	const opponentAutomatic = Boolean(latestResolvedTurn?.actions?.[opponentId]?.automatic);
	const automaticNotice = !latestResolvedTurn || (!ownAutomatic && !opponentAutomatic)
		? null
		: ownAutomatic && opponentAutomatic
			? `Tour ${latestResolvedTurn.turn} : aucun choix n’a été validé à temps. Le serveur a joué automatiquement pour les deux joueurs.`
			: ownAutomatic
				? `Tour ${latestResolvedTurn.turn} : votre coup a été joué automatiquement après 60 s sans choix.`
				: `Tour ${latestResolvedTurn.turn} : @${opponentName} n’a pas choisi à temps ; son coup a été joué automatiquement.`;

	const selectZone = (next: Zone) => {
		if (waiting) return;
		setZone(next);
		playTone("arenaTap");
		if (canConfirmChoice) setConfirmOpen(true);
	};
	const selectCard = (next: string) => {
		if (waiting) return;
		setCardId(next);
		playTone("arenaPick");
		if (zone && focusReady) setConfirmOpen(true);
	};

	return (
		<div className="page arena-page" data-quality={quality}>
			{automaticNotice && (
				<div className="arena-autoplay-notice" role="status">
					<Clock3 size={16} />
					<span>{automaticNotice}</span>
				</div>
			)}

			<BattleHud battle={battle} ownId={ownId} onRefresh={refresh} />

			<div className="arena-utility-row">
				<button type="button" className="arena-rules-trigger" onClick={() => setRulesOpen(true)}>
					<BookOpen size={15} /> Règles
				</button>
				{briefing ? (
					<span className="arena-briefing-state">
						<CheckCircle2 size={15} />
						{battle.arena.briefing.ownReady ? `Premier coup disponible · en attente de @${opponentName} · chrono en pause` : "Briefing obligatoire · le chrono est en pause"}
					</span>
				) : (
					<span>
						{battle.status === "ACTIVE"
							? "Sélectionnez une carte puis cliquez directement sur une zone pour confirmer."
							: "Partie terminée · consultez les scores et l’historique."}
					</span>
				)}
				<div className="arena-view-tools">
					{quality !== "2D" && (
						<>
							<span>Molette : zoom · Clic droit : déplacer</span>
							<button type="button" onClick={() => setResetViewKey((value) => value + 1)} title="Recentrer et rétablir le zoom du plateau">
								<RotateCcw size={14} /> Recentrer
							</button>
						</>
					)}
					<button type="button" onClick={() => setQuality(quality === "2D" ? "REDUCED" : "2D")}>
						{quality === "2D" ? "Plateau 3D" : "Vue 2D"}
					</button>
					{battle.status === "ACTIVE" && (
						<button type="button" className="arena-forfeit-trigger" onClick={() => setForfeitOpen(true)}>
							<Flag size={14} /> Abandonner
						</button>
					)}
				</div>
			</div>

			{(battle.status === "COMPLETED" || battle.status === "FORFEITED") && (
				<p className="arena-outcome" role="status">
					{battle.status === "FORFEITED"
						? battle.winnerId === ownId ? "Victoire par forfait" : "Défaite par forfait"
						: !battle.winnerId ? "Match nul" : battle.winnerId === ownId ? "Victoire" : "Défaite"} · {battle.challengerScore}–{battle.opponentScore}
				</p>
			)}

			<div className="arena-stage">
				{quality === "2D" ? (
					<BattleFallback2D arena={battle.arena} ownId={ownId} selectedZone={zone} onSelectZone={selectZone} onOpenCard={setDetailId} />
				) : (
					<Suspense fallback={<BattleFallback2D arena={battle.arena} ownId={ownId} selectedZone={zone} onSelectZone={selectZone} onOpenCard={setDetailId} />}>
						<BattleArena3D
							arena={battle.arena}
							ownId={ownId}
							quality={quality}
							animateIds={animateIds}
							selectedZone={zone}
							resetViewKey={resetViewKey}
							onSelectZone={selectZone}
							onOpenCard={setDetailId}
							onFailure={() => setQuality("2D")}
						/>
					</Suspense>
				)}
			</div>

			<section className="arena-play-dashboard" aria-label={battle.status === "ACTIVE" ? "Jouer le tour" : "Bilan du combat"}>
				{battle.status === "ACTIVE" && (
					<section className="arena-controls" aria-label="Votre tour">
						<div className="arena-hand-heading">
							<div>
								<span>VOTRE MAIN</span>
								<b>{cardId ? "Carte sélectionnée · choisissez maintenant une zone" : "Choisissez une carte à jouer"}</b>
							</div>
							<small>
								{hand.length} carte{hand.length > 1 ? "s" : ""} disponible{hand.length > 1 ? "s" : ""}
							</small>
						</div>
						<div className="arena-hand" role="group" aria-label="Cartes disponibles">
							{hand.map(({ cardInstance }) => (
								<div key={cardInstance.id} className="arena-hand-item" data-selected={cardId === cardInstance.id}>
									<WikiCard card={cardInstance.definition} compact effect="none" onClick={() => selectCard(cardInstance.id)} />
									<button type="button" onClick={() => setDetailId(cardInstance.id)} aria-label={`Détails de ${cardInstance.definition.article.title}`}>
										Détails
									</button>
								</div>
							))}
							{!hand.length && <p>Toutes vos cartes sont sur le plateau.</p>}
						</div>

						<div className="arena-action-bar">
							<div className="arena-focus-actions" role="group" aria-label={`Actions Focus, ${battle.arena.focus} restants`}>
								<span>
									FOCUS{" "}
									<strong>
										{"●".repeat(battle.arena.focus)}
										{"○".repeat(3 - battle.arena.focus)}
									</strong>
								</span>
								{(["NONE", "BOOST", "MOVE"] as const).map((choice) => (
									<button
										type="button"
										key={choice}
										aria-pressed={focus === choice}
										disabled={
											waiting ||
											(choice !== "NONE" && (battle.arena.focus === 0 || battle.arena.scoutUsed || (choice === "MOVE" && eligibleMoves.length === 0)))
										}
										onClick={() => {
											setFocus(choice);
											if (choice === "MOVE") playTone("arenaMove");
											else if (choice === "BOOST") playTone("arenaChip");
										}}
										title={
											choice === "BOOST"
												? "+20 % sur la carte jouée, pour ce tour"
												: choice === "MOVE"
													? "Déplacer une ancienne carte vers une zone adjacente"
													: "Jouer sans Focus"
										}>
										{choice === "NONE" ? "Sans" : choice === "BOOST" ? "Boost · 1" : "Déplacer · 1"}
									</button>
								))}
								<button
									type="button"
									disabled={waiting || briefing || battle.arena.scoutUsed || battle.arena.focus < 1 || scout.isPending}
									onClick={() => scout.mutate()}
									title="Révéler uniquement la zone adverse si elle est déjà choisie">
									Scout · 1
								</button>
							</div>
							{focus === "MOVE" && !waiting && (
								<div className="arena-move-choices">
									<label>
										Déplacer{" "}
										<select
											value={moveCardId}
											onChange={(event) => {
												setMoveCardId(event.target.value);
												const moved = eligibleMoves.find((entry) => entry.card.id === event.target.value);
												if (moved) {
													const firstDestination = zones.find((next) => Math.abs(zones.indexOf(next) - zones.indexOf(moved.zone)) === 1);
													if (firstDestination) setMoveTo(firstDestination);
												}
											}}>
											<option value="">Choisir une carte</option>
											{eligibleMoves.map((entry) => (
												<option value={entry.card.id} key={entry.card.id}>
													{battle.arena.visibleCards.find((card) => card.id === entry.card.id)?.definition.article.title ?? entry.card.id.slice(0, 8)} (
													{zoneLabels[entry.zone]})
												</option>
											))}
										</select>
									</label>
									<label>
										Vers{" "}
										<select value={moveTo} onChange={(event) => setMoveTo(event.target.value as Zone)}>
											{destinations.map((next) => (
												<option key={next} value={next}>
													{zoneLabels[next]}
												</option>
											))}
										</select>
									</label>
								</div>
							)}
							<div className="arena-zone-confirm-hint">
								<ShieldCheck size={16} />
								<span>{cardId ? "Cliquez sur Gauche, Centre ou Droite pour ouvrir la confirmation." : "Sélectionnez d’abord une carte."}</span>
							</div>
						</div>
						{play.isError && (
							<p className="form-error" role="alert">
								{actionError(play.error.message)}
							</p>
						)}
						{scout.isError && (
							<p className="form-error" role="alert">
								{actionError(scout.error.message)}
							</p>
						)}
					</section>
				)}
				<div className="arena-dashboard-heading">
					<div>
						<span>{battle.status === "ACTIVE" ? "À VOUS DE JOUER" : "RÉSULTAT DU COMBAT"}</span>
						<div className="arena-status" role="status">
							{briefing
								? battle.arena.briefing.ownReady
									? "Briefing terminé · vous pouvez déjà verrouiller votre premier coup pendant que le chrono reste en pause"
									: "Consultez les règles puis confirmez que vous êtes prêt"
								: battle.status === "COMPLETED"
									? "Combat terminé"
									: battle.status === "FORFEITED"
										? battle.winnerId === ownId ? "Victoire par forfait" : "Défaite par forfait"
									: !connected
										? "Connexion perdue · resynchronisation en cours"
										: battle.status === "ACTIVE"
											? battle.arena.ownAction
												? "Choix verrouillé · en attente de l'adversaire"
												: battle.arena.opponentReady
													? "Adversaire prêt · à vous de jouer"
													: opponentPresent === false
														? "Adversaire déconnecté · le timer continue"
														: cardId
															? "Carte sélectionnée · cliquez sur une zone pour confirmer"
															: "Choisissez une carte, puis une zone"
											: "Combat terminé"}
							{battle.arena.scoutUsed && <span> · Scout {battle.arena.scoutZone ? `: zone ${zoneLabels[battle.arena.scoutZone]}` : "en attente de son choix"}</span>}
						</div>
					</div>
					<small>Les décisions sont validées par le serveur.</small>
				</div>

				<details className="arena-quick-rules">
					<summary>Rappel des règles</summary>
					<div className="arena-quick-rules-content">
						<span>
							<b>1.</b> Jouez 1 carte inutilisée
						</span>
						<span>
							<b>2.</b> Choisissez une zone
						</span>
						<span>
							<b>3.</b> ATK / DEF / PWR de la zone s'additionnent
						</span>
						<span>
							<b>4.</b> Chaque zone gagnée = +1 point
						</span>
						<span>
							<b>5.</b> 5 tours · 3 Focus pour tout le match
						</span>
					</div>
				</details>

				<div className="arena-zone-section">
					<div className="arena-zone-section-heading">
						<div>
							<span>{battle.status === "ACTIVE" ? "DERNIÈRE ÉTAPE" : "SCORES DES ZONES"}</span>
							<b>{battle.status === "ACTIVE" ? "Choisissez où jouer" : "Valeurs à la fin du match"}</b>
						</div>
						<small>Vous / adversaire</small>
					</div>
					<div
						className="arena-zone-rail"
						role={battle.status === "ACTIVE" ? "group" : undefined}
						aria-label={battle.status === "ACTIVE" ? "Choisir une zone" : "Scores des zones"}>
						{zones.map((candidate) => {
							const content = (
								<>
									<span>{zoneLabels[candidate]}</span>
									<strong>{stats[battle.arena.currentRules[candidate]]}</strong>
									<small>
										{battle.status === "ACTIVE" ? `Après : ${battle.arena.nextRules ? stats[battle.arena.nextRules[candidate]] : "-"}` : "Score de zone"}
									</small>
									<em>
										{battle.arena.zoneValues[candidate]?.[ownId] ?? 0} /{" "}
										{Object.entries(battle.arena.zoneValues[candidate] ?? {}).find(([id]) => id !== ownId)?.[1] ?? 0}
									</em>
								</>
							);
							return battle.status === "ACTIVE" ? (
								<button key={candidate} type="button" aria-pressed={zone === candidate} disabled={waiting} onClick={() => selectZone(candidate)}>
									{content}
								</button>
							) : (
								<div className="arena-zone-card" key={candidate}>
									{content}
								</div>
							);
						})}
					</div>
				</div>
			</section>

			<BattleTurnHistory battle={battle} ownId={ownId} onOpenCard={setDetailId} />

			{confirmOpen && selectedCard && zone && (
				<div className="arena-confirm-backdrop" role="presentation">
					<section className="arena-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="arena-confirm-title">
						<header>
							<div>
								<span>CONFIRMATION</span>
								<h2 id="arena-confirm-title">Jouer cette carte en {zoneLabels[zone]} ?</h2>
							</div>
							<button
								type="button"
								onClick={() => {
									setConfirmOpen(false);
									setZone(null);
								}}
								aria-label="Annuler">
								<X />
							</button>
						</header>
						<div className="arena-confirm-content">
							<div className="arena-confirm-card">
								<WikiCard card={selectedCard} compact effect="none" />
							</div>
							<div className="arena-confirm-summary">
								<div>
									<span>ZONE</span>
									<b>{zoneLabels[zone]}</b>
								</div>
								<div className="arena-confirm-rule">
									<span>POUR GAGNER CETTE ZONE</span>
									<b>On additionne {statNames[battle.arena.currentRules[zone]]} des cartes. Le plus grand total gagne 1 point.</b>
								</div>
								<div>
									<span>FOCUS</span>
									<b>
										{selectedFocus?.type === "BOOST" ? "Boost +20 %" : selectedFocus?.type === "MOVE" ? `Déplacer → ${zoneLabels[selectedFocus.to]}` : "Aucun"}
									</b>
								</div>
							</div>
						</div>
						<footer>
							<button
								type="button"
								className="secondary"
								disabled={play.isPending}
								onClick={() => {
									setConfirmOpen(false);
									setZone(null);
								}}>
								Annuler
							</button>
							<button type="button" className="primary" disabled={play.isPending || !canConfirmChoice} onClick={() => play.mutate()}>
								<ShieldCheck size={16} /> Confirmer le coup
							</button>
						</footer>
					</section>
				</div>
			)}

			<BattleRulesIntro
				open={rulesOpen}
				opponentName={opponentName}
				ready={battle.arena.briefing.ownReady}
				waitingForOpponent={briefing && battle.arena.briefing.ownReady && !battle.arena.briefing.opponentReady}
				onClose={() => setRulesOpen(false)}
				onFinish={() => {
					if (briefing && !battle.arena.briefing.ownReady) ready.mutate();
					else setRulesOpen(false);
				}}
			/>
			{ready.isError && (
				<p className="form-error arena-ready-error" role="alert">
					{actionError(ready.error.message)}
				</p>
			)}
			{forfeitOpen && battle.status === "ACTIVE" && (
				<div className="arena-confirm-backdrop" role="presentation">
					<section className="arena-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="arena-forfeit-title">
						<header>
							<div>
								<span>FORFAIT</span>
								<h2 id="arena-forfeit-title">Quitter ce combat ?</h2>
							</div>
							<button type="button" onClick={() => setForfeitOpen(false)} aria-label="Fermer"><X /></button>
						</header>
						<div className="arena-confirm-content">
							<p>La partie sera immédiatement terminée et @{opponentName} gagnera par forfait.</p>
						</div>
						<footer>
							<button type="button" className="secondary" disabled={forfeit.isPending} onClick={() => setForfeitOpen(false)}>Continuer le combat</button>
							<button type="button" className="primary arena-forfeit-confirm" disabled={forfeit.isPending} onClick={() => forfeit.mutate()}>
								<Flag size={16} /> Confirmer le forfait
							</button>
						</footer>
						{forfeit.isError && <p className="form-error" role="alert">{actionError(forfeit.error.message)}</p>}
					</section>
				</div>
			)}
			<CardDetailModal card={detail} onClose={() => setDetailId(null)} contextLabel="WikiCard Arena" />
		</div>
	);
}
