import type { CardDefinition } from "../../lib/types";

export type Zone = "LEFT" | "CENTER" | "RIGHT";
export type Stat = "attack" | "defense" | "power";
export type FocusChoice = { type: "BOOST" } | { type: "MOVE"; cardId: string; to: Zone } | null;
export interface Placement {
	playerId: string;
	card: { id: string; attack: number; defense: number; power: number };
	zone: Zone;
	playedTurn: number;
}
export interface ArenaState {
	serverNow: string;
	turn: number;
	deadline: string | null;
	board: Placement[];
	scores: Record<string, number>;
	focus: number;
	opponentFocus: number;
	phase: "BRIEFING" | "CHOOSING" | "LOCKED" | "COMPLETED";
	briefing: { active: boolean; ownReady: boolean; opponentReady: boolean };
	ownAction: { cardInstanceId: string; zone: Zone; focus: FocusChoice } | null;
	opponentReady: boolean;
	scoutUsed: boolean;
	scoutZone: Zone | null;
	currentRules: Record<Zone, Stat>;
	nextRules: Record<Zone, Stat> | null;
	zoneValues: Record<Zone, Record<string, number>>;
	visibleCards: Array<{ id: string; definition: CardDefinition }>;
}
export interface ArenaBattle {
	id: string;
	status: "PENDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "FORFEITED";
	challengerId: string;
	opponentId: string;
	challengerScore: number;
	opponentScore: number;
	winnerId: string | null;
	challenger: { username: string; avatarUrl?: string | null };
	opponent: { username: string; avatarUrl?: string | null };
	players: Array<{ userId: string; deck: { cards: Array<{ cardInstance: { id: string; definition: CardDefinition } }> } | null }>;
	turns: Array<{
		turn: number;
		actions: Record<string, { cardInstanceId: string; zone: Zone; focus: FocusChoice; automatic?: boolean }>;
		result: {
			board: Placement[];
			zones: Record<Zone, { stat?: Stat; winnerId: string | null; values: Record<string, number> }>;
			points?: Record<string, number>;
			scores?: Record<string, number>;
			rules?: Record<Zone, Stat>;
		};
	}>;
	arena: ArenaState;
}
