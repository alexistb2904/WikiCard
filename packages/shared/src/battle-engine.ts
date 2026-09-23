import { SeededRandom } from "./pack-engine.js";

export const BATTLE_ENGINE_VERSION = "duel-v1";

export interface BattleCard { id: string; attack: number; defense: number; power: number }
export interface BattleActionInput { playerId: string; card: BattleCard }
export interface BattleRoundResult {
  round: number;
  firstPlayerId: string;
  secondPlayerId: string;
  firstScore: number;
  secondScore: number;
  winnerId: string | null;
  damage: number;
}

export function resolveBattleRound(
  round: number,
  first: BattleActionInput,
  second: BattleActionInput,
  seed: number,
): BattleRoundResult {
  const rng = new SeededRandom((seed + round * 2654435761) >>> 0);
  const varianceA = 0.96 + rng.next() * 0.08;
  const varianceB = 0.96 + rng.next() * 0.08;
  const firstScore = Math.round((first.card.attack * 0.62 + first.card.defense * 0.28 + first.card.power * 0.10) * varianceA);
  const secondScore = Math.round((second.card.attack * 0.62 + second.card.defense * 0.28 + second.card.power * 0.10) * varianceB);
  const difference = firstScore - secondScore;
  return {
    round,
    firstPlayerId: first.playerId,
    secondPlayerId: second.playerId,
    firstScore,
    secondScore,
    winnerId: difference === 0 ? null : difference > 0 ? first.playerId : second.playerId,
    damage: Math.min(2500, Math.max(0, Math.round(Math.abs(difference) * 0.35))),
  };
}
