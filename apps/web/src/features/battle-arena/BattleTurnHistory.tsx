import { ChevronDown, MoveRight, Sparkles, TimerOff } from "lucide-react";
import type { CardDefinition } from "../../lib/types";
import type { ArenaBattle, FocusChoice, Zone } from "./types";

const zoneLabels: Record<Zone, string> = { LEFT: "Gauche", CENTER: "Centre", RIGHT: "Droite" };
const statLabels = { attack: "ATK", defense: "DEF", power: "PWR" } as const;

function focusLabel(focus: FocusChoice) {
	if (!focus) return "Sans Focus";
	if (focus.type === "BOOST") return "Boost +20 %";
	return `Déplacement → ${zoneLabels[focus.to]}`;
}

function cardImage(card?: CardDefinition) {
	return card?.imageOverrideUrl ?? card?.article.imageOverrideUrl ?? card?.article.imageUrl ?? null;
}

export function BattleTurnHistory({ battle, ownId, onOpenCard }: { battle: ArenaBattle; ownId: string; onOpenCard(cardId: string): void }) {
	if (!battle.turns.length) return null;
	const cardById = new Map(battle.arena.visibleCards.map((entry) => [entry.id, entry.definition]));

	return (
		<details className="arena-history" aria-label="Historique des tours">
			<summary className="arena-history-heading">
				<div>
					<span>HISTORIQUE</span>
					<h3>Rejouer la partie tour par tour</h3>
				</div>
				<small>
					{battle.turns.length} tour{battle.turns.length > 1 ? "s" : ""} résolu{battle.turns.length > 1 ? "s" : ""}
				</small>
				<ChevronDown size={19} aria-hidden="true" />
			</summary>
			<div className="arena-history-list">
				{battle.turns.map((turn) => {
					const ownAction = turn.actions[ownId];
					const opponentEntry = Object.entries(turn.actions).find(([id]) => id !== ownId);
					const opponentAction = opponentEntry?.[1];
					const ownPoints = turn.result.points?.[ownId] ?? Object.values(turn.result.zones).filter((zone) => zone.winnerId === ownId).length;
					const opponentId = opponentEntry?.[0] ?? (ownId === battle.challengerId ? battle.opponentId : battle.challengerId);
					const opponentPoints = turn.result.points?.[opponentId] ?? Object.values(turn.result.zones).filter((zone) => zone.winnerId === opponentId).length;
					const ownScore = turn.result.scores?.[ownId];
					const opponentScore = turn.result.scores?.[opponentId];
					return (
						<details className="arena-history-turn" key={turn.turn}>
							<summary>
								<div className="arena-history-turn-number">
									<span>TOUR</span>
									<strong>{turn.turn}</strong>
								</div>
								<div className="arena-history-turn-score">
									<b>+{ownPoints} vous</b>
									<span>·</span>
									<b>+{opponentPoints} adversaire</b>
									{typeof ownScore === "number" && typeof opponentScore === "number" && (
										<small>
											Score {ownScore}–{opponentScore}
										</small>
									)}
								</div>
								<ChevronDown size={17} />
							</summary>
							<div className="arena-history-body">
								<div className="arena-history-actions">
									<HistoryAction label="VOUS" action={ownAction} card={ownAction ? cardById.get(ownAction.cardInstanceId) : undefined} onOpenCard={onOpenCard} />
									<HistoryAction
										label="ADVERSAIRE"
										action={opponentAction}
										card={opponentAction ? cardById.get(opponentAction.cardInstanceId) : undefined}
										onOpenCard={onOpenCard}
									/>
								</div>
								<div className="arena-history-zones">
									{(["LEFT", "CENTER", "RIGHT"] as Zone[]).map((zone) => {
										const result = turn.result.zones[zone];
										const stat = result.stat ?? turn.result.rules?.[zone];
										const ownValue = result.values?.[ownId] ?? 0;
										const opponentValue = result.values?.[opponentId] ?? 0;
										const winner = result.winnerId === ownId ? "Vous" : result.winnerId === opponentId ? "Adversaire" : "Égalité";
										return (
											<div
												className="arena-history-zone"
												data-winner={result.winnerId === ownId ? "self" : result.winnerId === opponentId ? "opponent" : "draw"}
												key={zone}>
												<header>
													<span>{zoneLabels[zone]}</span>
													<strong>{stat ? statLabels[stat] : "-"}</strong>
												</header>
												<div>
													<b>{ownValue}</b>
													<span>vs</span>
													<b>{opponentValue}</b>
												</div>
												<small>
													{winner}
													{result.winnerId ? " · +1" : " · +0"}
												</small>
											</div>
										);
									})}
								</div>
							</div>
						</details>
					);
				})}
			</div>
		</details>
	);
}

function HistoryAction({
	label,
	action,
	card,
	onOpenCard,
}: {
	label: string;
	action: ArenaBattle["turns"][number]["actions"][string] | undefined;
	card: CardDefinition | undefined;
	onOpenCard(cardId: string): void;
}) {
	if (!action)
		return (
			<div className="arena-history-action is-empty">
				<span>{label}</span>
				<b>Aucune action</b>
			</div>
		);
	const image = cardImage(card);
	return (
		<button type="button" className="arena-history-action" onClick={() => onOpenCard(action.cardInstanceId)}>
			<div className="arena-history-action-image">{image ? <img src={image} alt="" loading="lazy" /> : <span>W</span>}</div>
			<div className="arena-history-action-copy">
				<span>
					{label}
					{action.automatic ? " · AUTO" : ""}
				</span>
				<b>{card?.article.title ?? "Carte WikiCard"}</b>
				<small>{zoneLabels[action.zone]}</small>
				<em>
					{action.focus?.type === "BOOST" ? (
						<Sparkles size={12} />
					) : action.focus?.type === "MOVE" ? (
						<MoveRight size={12} />
					) : action.automatic ? (
						<TimerOff size={12} />
					) : null}
					{focusLabel(action.focus ?? null)}
				</em>
			</div>
		</button>
	);
}
