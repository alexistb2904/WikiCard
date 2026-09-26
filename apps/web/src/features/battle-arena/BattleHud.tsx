import { useEffect, useRef, useState } from "react";
import { remainingArenaSeconds } from "./arenaClock";
import { playTone } from "../../stores/audio";
import type { ArenaBattle } from "./types";

export function BattleHud({ battle, ownId, onRefresh }: { battle: ArenaBattle; ownId: string; onRefresh(): void }) {
	const [now, setNow] = useState(Date.now);
	const [receivedAt, setReceivedAt] = useState(Date.now);
	const warnedTurn = useRef<number | null>(null);
	useEffect(() => setReceivedAt(Date.now()), [battle.arena.serverNow]);
	useEffect(() => {
		if (battle.status !== "ACTIVE" || !battle.arena.deadline) return;
		const timer = window.setInterval(() => setNow(Date.now()), 250);
		return () => window.clearInterval(timer);
	}, [battle.status, battle.arena.deadline]);
	useEffect(() => {
		const onVisible = () => { if (document.visibilityState === "visible") onRefresh(); };
		document.addEventListener("visibilitychange", onVisible);
		return () => document.removeEventListener("visibilitychange", onVisible);
	}, [onRefresh]);
	const ownChallenger = ownId === battle.challengerId;
	const own = ownChallenger ? battle.challenger : battle.opponent;
	const opponent = ownChallenger ? battle.opponent : battle.challenger;
	const seconds = remainingArenaSeconds(battle.arena.deadline, battle.arena.serverNow, receivedAt, now);
	useEffect(() => {
		if (battle.status === "ACTIVE" && seconds === 3 && !battle.arena.ownAction && warnedTurn.current !== battle.arena.turn) {
			warnedTurn.current = battle.arena.turn;
			playTone("arenaTimer");
		}
	}, [battle.status, battle.arena.ownAction, battle.arena.turn, seconds]);
	return <header className="arena-hud" aria-label="Score du duel">
		<div className="arena-hud-player">{own.avatarUrl && <img src={own.avatarUrl} alt="" />}<span>VOUS · @{own.username}</span><strong>{ownChallenger ? battle.challengerScore : battle.opponentScore}</strong></div>
		<div className="arena-hud-center"><span>{battle.status === "COMPLETED" ? "PARTIE TERMINÉE" : battle.arena.phase === "BRIEFING" ? "BRIEFING" : `TOUR ${battle.arena.turn}/5`}</span><strong aria-live={seconds <= 5 ? "polite" : "off"} className={seconds <= 5 && battle.status === "ACTIVE" && battle.arena.phase !== "BRIEFING" ? "urgent" : ""}>{battle.arena.phase === "BRIEFING" ? battle.arena.briefing.ownReady ? "PRÊT" : "RÈGLES" : battle.status === "ACTIVE" ? `${seconds}s` : "✦"}</strong></div>
		<div className="arena-hud-player opponent">{opponent.avatarUrl && <img src={opponent.avatarUrl} alt="" />}<span>@{opponent.username}</span><strong>{ownChallenger ? battle.opponentScore : battle.challengerScore}</strong></div>
	</header>;
}
