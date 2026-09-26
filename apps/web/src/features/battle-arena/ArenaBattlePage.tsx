import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BookOpen, CheckCircle2 } from "lucide-react";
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
import type { ArenaBattle, FocusChoice, Placement, Zone } from "./types";
import "./arena.css";

const BattleArena3D = lazy(() => import("./BattleArena3D").then((module) => ({ default: module.BattleArena3D })));
const zones: Zone[] = ["LEFT", "CENTER", "RIGHT"];
const zoneLabels: Record<Zone, string> = { LEFT: "Gauche", CENTER: "Centre", RIGHT: "Droite" };
const stats = { attack: "ATK", defense: "DEF", power: "PWR" };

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
	const qc = useQueryClient();
	const [quality, setQuality] = useState<ArenaQuality>(() => detectArenaQuality());
	const [cardId, setCardId] = useState<string | null>(null);
	const [zone, setZone] = useState<Zone | null>(null);
	const [focus, setFocus] = useState<"NONE" | "BOOST" | "MOVE">("NONE");
	const [moveCardId, setMoveCardId] = useState<string>("");
	const [moveTo, setMoveTo] = useState<Zone>("CENTER");
	const [detailId, setDetailId] = useState<string | null>(null);
	const [animateIds, setAnimateIds] = useState<string[]>([]);
	const [connected, setConnected] = useState(true);
	const [opponentPresent, setOpponentPresent] = useState<boolean | null>(null);
	const [rulesOpen, setRulesOpen] = useState(() => battle.arena.phase === "BRIEFING" && !battle.arena.briefing.ownReady);
	const previous = useRef<Placement[] | null>(null);
	const refresh = useCallback(() => { void qc.invalidateQueries({ queryKey: ["battle", battle.id] }); }, [qc, battle.id]);
	useEffect(() => {
		const socket = getRealtimeSocket();
		setConnected(socket.connected);
		const onConnect = () => { setConnected(true); refresh(); };
		const onDisconnect = () => setConnected(false);
		const onPresence = (event: { battleId: string; userId: string; connected: boolean }) => {
			if (event.battleId === battle.id && event.userId !== ownId) setOpponentPresent(event.connected);
		};
		socket.on("connect", onConnect); socket.on("disconnect", onDisconnect); socket.on("battle:presence", onPresence);
		return () => { socket.off("connect", onConnect); socket.off("disconnect", onDisconnect); socket.off("battle:presence", onPresence); };
	}, [battle.id, ownId, refresh]);
	useEffect(() => {
		const appeared = newPlacements(previous.current, battle.arena.board);
		setAnimateIds(appeared);
		if (appeared.length) playTone("arenaPlace");
		previous.current = battle.arena.board;
	}, [battle.arena.board]);
	useEffect(() => { setCardId(null); setZone(null); setFocus("NONE"); setMoveCardId(""); }, [battle.arena.turn]);
	useEffect(() => {
		if (battle.arena.phase === "BRIEFING" && !battle.arena.briefing.ownReady) setRulesOpen(true);
	}, [battle.arena.phase, battle.arena.briefing.ownReady]);
	const ownDeck = battle.players.find((player) => player.userId === ownId)?.deck;
	const used = new Set(battle.arena.board.filter((entry) => entry.playerId === ownId).map((entry) => entry.card.id));
	const hand = ownDeck?.cards.filter((entry) => !used.has(entry.cardInstance.id)) ?? [];
	const eligibleMoves = battle.arena.board.filter((entry) => entry.playerId === ownId && entry.playedTurn < battle.arena.turn);
	const movedCard = eligibleMoves.find((entry) => entry.card.id === moveCardId);
	const destinations = movedCard ? zones.filter((candidate) => Math.abs(zones.indexOf(candidate) - zones.indexOf(movedCard.zone)) === 1) : [];
	const selectedFocus: FocusChoice = focus === "BOOST" ? { type: "BOOST" } : focus === "MOVE" && moveCardId && destinations.includes(moveTo) ? { type: "MOVE", cardId: moveCardId, to: moveTo } : null;
	const briefing = battle.arena.phase === "BRIEFING";
	const waiting = battle.status !== "ACTIVE" || briefing || Boolean(battle.arena.ownAction);
	const canPlay = !waiting && Boolean(cardId && zone) && (focus !== "MOVE" || Boolean(selectedFocus)) && (focus === "NONE" || battle.arena.focus > 0) && !(battle.arena.scoutUsed && focus !== "NONE");
	const ready = useMutation({
		mutationFn: () => api(`/battles/${battle.id}/ready`, { method: "POST", body: "{}" }),
		onSuccess: () => { playTone("arenaLock"); setRulesOpen(false); refresh(); },
	});
	const play = useMutation({
		mutationFn: () => api(`/battles/${battle.id}/actions`, { method: "POST", body: JSON.stringify({ turn: battle.arena.turn, cardInstanceId: cardId, zone, focus: selectedFocus }) }),
		onSuccess: () => { playTone("arenaLock"); refresh(); },
	});
	const scout = useMutation({
		mutationFn: () => api(`/battles/${battle.id}/scout`, { method: "POST", body: JSON.stringify({ turn: battle.arena.turn }) }),
		onSuccess: () => { playTone("arenaChip"); refresh(); },
	});
	const detail = useMemo(() => ownDeck?.cards.find((entry) => entry.cardInstance.id === detailId)?.cardInstance.definition ?? battle.arena.visibleCards.find((entry) => entry.id === detailId)?.definition ?? null, [ownDeck, battle.arena.visibleCards, detailId]);
	const selectZone = (next: Zone) => { if (!waiting) { setZone(next); playTone("arenaTap"); } };
	const selectCard = (next: string) => { if (!waiting) { setCardId(next); playTone("arenaPick"); } };
	const ownChallenger = ownId === battle.challengerId;
	const opponentName = ownChallenger ? battle.opponent.username : battle.challenger.username;
	return <div className="page arena-page" data-quality={quality}>
		<BattleHud battle={battle} ownId={ownId} onRefresh={refresh} />
		<div className="arena-utility-row">
			<button type="button" className="arena-rules-trigger" onClick={() => setRulesOpen(true)}><BookOpen size={15} /> Règles</button>
			{briefing ? <span className="arena-briefing-state"><CheckCircle2 size={15} />{battle.arena.briefing.ownReady ? `Vous êtes prêt · en attente de @${opponentName}` : "Briefing obligatoire · le chrono est en pause"}</span> : <span>Chaque zone annonce sa stat actuelle et la suivante.</span>}
		</div>
		{battle.status === "COMPLETED" && <p className="arena-outcome" role="status">{!battle.winnerId ? "Match nul" : battle.winnerId === ownId ? "Victoire" : "Défaite"} · {battle.challengerScore}–{battle.opponentScore}</p>}
		<div className="arena-stage">
			{quality === "2D" ? <BattleFallback2D arena={battle.arena} ownId={ownId} selectedZone={zone} onSelectZone={selectZone} onOpenCard={setDetailId} /> :
				<Suspense fallback={<BattleFallback2D arena={battle.arena} ownId={ownId} selectedZone={zone} onSelectZone={selectZone} onOpenCard={setDetailId} />}>
					<BattleArena3D arena={battle.arena} ownId={ownId} quality={quality} animateIds={animateIds} selectedZone={zone} onSelectZone={selectZone} onOpenCard={setDetailId} onFailure={() => setQuality("2D")} />
				</Suspense>}
		</div>
		<nav className="arena-zone-rail" aria-label="Choisir une zone">
			{zones.map((candidate) => <button key={candidate} type="button" aria-pressed={zone === candidate} disabled={waiting} onClick={() => selectZone(candidate)}>
				<span>{zoneLabels[candidate]}</span><strong>{stats[battle.arena.currentRules[candidate]]}</strong>
				<small>Après : {battle.arena.nextRules ? stats[battle.arena.nextRules[candidate]] : "—"}</small>
				<em>{battle.arena.zoneValues[candidate]?.[ownId] ?? 0} / {Object.entries(battle.arena.zoneValues[candidate] ?? {}).find(([id]) => id !== ownId)?.[1] ?? 0}</em>
			</button>)}
		</nav>
		<div className="arena-status" role="status">
			{briefing ? battle.arena.briefing.ownReady ? "Briefing terminé · le tour commencera dès que les deux joueurs seront prêts" : "Consultez les règles puis confirmez que vous êtes prêt" : !connected ? "Connexion perdue · resynchronisation en cours" : battle.status === "ACTIVE" ? battle.arena.ownAction ? "Choix verrouillé · en attente de l\'adversaire" : battle.arena.opponentReady ? "Adversaire prêt · à vous de jouer" : opponentPresent === false ? "Adversaire déconnecté · le timer continue" : "L\'adversaire choisit sa carte" : "Combat terminé"}
			{battle.arena.scoutUsed && <span> · Scout {battle.arena.scoutZone ? `: zone ${zoneLabels[battle.arena.scoutZone]}` : "en attente de son choix"}</span>}
		</div>
		{battle.arena.board.length > 0 && <details className="arena-card-ledger">
			<summary>Cartes posées · {battle.arena.board.length}</summary>
			<div>{battle.arena.board.map((entry) => <button type="button" key={`${entry.playerId}:${entry.card.id}`} onClick={() => setDetailId(entry.card.id)}>
				{entry.playerId === ownId ? "Vous" : "Adversaire"} · {battle.arena.visibleCards.find((card) => card.id === entry.card.id)?.definition.article.title ?? "Carte"} · {zoneLabels[entry.zone]}
			</button>)}</div>
		</details>}
		{battle.status === "ACTIVE" && <section className="arena-controls" aria-label="Votre tour">
			<div className="arena-hand" role="group" aria-label="Cartes disponibles">
				{hand.map(({ cardInstance }) => <div key={cardInstance.id} className="arena-hand-item" data-selected={cardId === cardInstance.id}>
					<WikiCard card={cardInstance.definition} compact effect="none" onClick={() => selectCard(cardInstance.id)} />
					<button type="button" onClick={() => setDetailId(cardInstance.id)} aria-label={`Détails de ${cardInstance.definition.article.title}`}>Détails</button>
				</div>)}
				{!hand.length && <p>Toutes vos cartes sont sur le plateau.</p>}
			</div>
			<div className="arena-action-bar">
				<div className="arena-focus-actions" role="group" aria-label={`Actions Focus, ${battle.arena.focus} restants`}>
					<span>FOCUS <strong>{"●".repeat(battle.arena.focus)}{"○".repeat(3 - battle.arena.focus)}</strong></span>
					{(["NONE", "BOOST", "MOVE"] as const).map((choice) => <button type="button" key={choice} aria-pressed={focus === choice} disabled={waiting || (choice !== "NONE" && (battle.arena.focus === 0 || battle.arena.scoutUsed || (choice === "MOVE" && eligibleMoves.length === 0)))} onClick={() => { setFocus(choice); if (choice === "MOVE") playTone("arenaMove"); else if (choice === "BOOST") playTone("arenaChip"); }} title={choice === "BOOST" ? "+20 % sur la carte jouée, pour ce tour" : choice === "MOVE" ? "Déplacer une ancienne carte vers une zone adjacente" : "Jouer sans Focus"}>{choice === "NONE" ? "Sans" : choice === "BOOST" ? "Boost · 1" : "Déplacer · 1"}</button>)}
					<button type="button" disabled={waiting || battle.arena.scoutUsed || battle.arena.focus < 1 || scout.isPending} onClick={() => scout.mutate()} title="Révéler uniquement la zone adverse si elle est déjà choisie">Scout · 1</button>
				</div>
				{focus === "MOVE" && !waiting && <div className="arena-move-choices">
					<label>Déplacer <select value={moveCardId} onChange={(event) => { setMoveCardId(event.target.value); const moved = eligibleMoves.find((entry) => entry.card.id === event.target.value); if (moved) setMoveTo(zones.find((next) => Math.abs(zones.indexOf(next) - zones.indexOf(moved.zone)) === 1)!); }}><option value="">Choisir une carte</option>{eligibleMoves.map((entry) => <option value={entry.card.id} key={entry.card.id}>{battle.arena.visibleCards.find((card) => card.id === entry.card.id)?.definition.article.title ?? entry.card.id.slice(0, 8)} ({zoneLabels[entry.zone]})</option>)}</select></label>
					<label>Vers <select value={moveTo} onChange={(event) => setMoveTo(event.target.value as Zone)}>{destinations.map((next) => <option key={next} value={next}>{zoneLabels[next]}</option>)}</select></label>
				</div>}
				<button className="arena-submit" type="button" disabled={!canPlay || play.isPending} onClick={() => play.mutate()}>JOUER LA CARTE</button>
			</div>
			{play.isError && <p className="form-error" role="alert">{actionError(play.error.message)}</p>}
			{scout.isError && <p className="form-error" role="alert">{actionError(scout.error.message)}</p>}
		</section>}
		<footer className="arena-options"><button type="button" onClick={() => setQuality(quality === "2D" ? "REDUCED" : "2D")}>{quality === "2D" ? "Essayer le plateau 3D" : "Passer en 2D"}</button><span>Les décisions sont validées par le serveur.</span></footer>
		<BattleRulesIntro open={rulesOpen} opponentName={opponentName} ready={battle.arena.briefing.ownReady} waitingForOpponent={briefing && battle.arena.briefing.ownReady && !battle.arena.briefing.opponentReady} onClose={() => setRulesOpen(false)} onFinish={() => { if (briefing && !battle.arena.briefing.ownReady) ready.mutate(); else setRulesOpen(false); }} />
		{ready.isError && <p className="form-error arena-ready-error" role="alert">{actionError(ready.error.message)}</p>}
		<CardDetailModal card={detail} onClose={() => setDetailId(null)} contextLabel="WikiCard Arena" />
	</div>;
}
