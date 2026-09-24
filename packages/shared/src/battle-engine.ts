import { SeededRandom } from "./pack-engine.js";

export const LEGACY_BATTLE_ENGINE_VERSION = "duel-v1";
export const BATTLE_ENGINE_VERSION = "duel-v2";

export interface BattleCard {
	id: string;
	attack: number;
	defense: number;
	power: number;
}
export interface BattleActionInput {
	playerId: string;
	card: BattleCard;
}
export type BattleRoundRuleKey = "ASSAULT" | "FORTRESS" | "POWER" | "TACTIC" | "FINAL";
export interface BattleRoundRule {
	key: BattleRoundRuleKey;
	label: string;
	description: string;
	attackWeight: number;
	defenseWeight: number;
	powerWeight: number;
}

export const BATTLE_ROUND_RULES: readonly BattleRoundRule[] = Object.freeze([
	Object.freeze({ key: "ASSAULT", label: "Assaut", description: "L’attaque compte surtout sur cette manche.", attackWeight: 0.7, defenseWeight: 0.1, powerWeight: 0.2 }),
	Object.freeze({ key: "FORTRESS", label: "Forteresse", description: "La défense devient la statistique principale.", attackWeight: 0.1, defenseWeight: 0.7, powerWeight: 0.2 }),
	Object.freeze({ key: "POWER", label: "Puissance", description: "La puissance brute domine ce tour.", attackWeight: 0.15, defenseWeight: 0.15, powerWeight: 0.7 }),
	Object.freeze({ key: "TACTIC", label: "Tactique", description: "Attaque et défense doivent rester équilibrées.", attackWeight: 0.45, defenseWeight: 0.45, powerWeight: 0.1 }),
	Object.freeze({ key: "FINAL", label: "Final", description: "Toutes les statistiques comptent pour le dernier pli.", attackWeight: 0.4, defenseWeight: 0.25, powerWeight: 0.35 }),
]);

export interface BattleRoundResult {
	round: number;
	rule: BattleRoundRuleKey;
	ruleLabel: string;
	firstPlayerId: string;
	secondPlayerId: string;
	firstScore: number;
	secondScore: number;
	winnerId: string | null;
	damage: number;
}

function weightedScore(card: BattleCard, rule: BattleRoundRule): number {
	return card.attack * rule.attackWeight + card.defense * rule.defenseWeight + card.power * rule.powerWeight;
}

export function battleRuleForRound(round: number): BattleRoundRule {
	const index = Math.max(0, Math.floor(round) - 1) % BATTLE_ROUND_RULES.length;
	return BATTLE_ROUND_RULES[index]!;
}

export function resolveBattleRound(round: number, first: BattleActionInput, second: BattleActionInput, seed: number): BattleRoundResult {
	const rule = battleRuleForRound(round);
	const rng = new SeededRandom((seed + round * 2654435761) >>> 0);
	const varianceA = 0.97 + rng.next() * 0.06;
	const varianceB = 0.97 + rng.next() * 0.06;
	const firstScore = Math.round(weightedScore(first.card, rule) * varianceA);
	const secondScore = Math.round(weightedScore(second.card, rule) * varianceB);
	const difference = firstScore - secondScore;
	return {
		round,
		rule: rule.key,
		ruleLabel: rule.label,
		firstPlayerId: first.playerId,
		secondPlayerId: second.playerId,
		firstScore,
		secondScore,
		winnerId: difference === 0 ? null : difference > 0 ? first.playerId : second.playerId,
		damage: Math.min(2500, Math.max(0, Math.round(Math.abs(difference) * 0.35))),
	};
}

export function resolveLegacyBattleRound(round: number, first: BattleActionInput, second: BattleActionInput, seed: number): BattleRoundResult {
	const rng = new SeededRandom((seed + round * 2654435761) >>> 0);
	const varianceA = 0.96 + rng.next() * 0.08;
	const varianceB = 0.96 + rng.next() * 0.08;
	const firstScore = Math.round((first.card.attack * 0.62 + first.card.defense * 0.28 + first.card.power * 0.1) * varianceA);
	const secondScore = Math.round((second.card.attack * 0.62 + second.card.defense * 0.28 + second.card.power * 0.1) * varianceB);
	const difference = firstScore - secondScore;
	return {
		round,
		rule: "TACTIC",
		ruleLabel: "Classique",
		firstPlayerId: first.playerId,
		secondPlayerId: second.playerId,
		firstScore,
		secondScore,
		winnerId: difference === 0 ? null : difference > 0 ? first.playerId : second.playerId,
		damage: Math.min(2500, Math.max(0, Math.round(Math.abs(difference) * 0.35))),
	};
}
