/** Deterministic rules shared by the server and the read-only battle UI. */
export const ARENA_ENGINE_VERSION = "arena-v1";
export const ARENA_TURN_MS = 60_000;
export const ARENA_TURNS = 5;
export const ARENA_START_FOCUS = 3;
export const ARENA_ZONES = ["LEFT", "CENTER", "RIGHT"] as const;
export type ArenaZone = (typeof ARENA_ZONES)[number];
export type ArenaStat = "attack" | "defense" | "power";
export interface ArenaCard { id: string; attack: number; defense: number; power: number }
export interface ArenaPlacement { playerId: string; card: ArenaCard; zone: ArenaZone; playedTurn: number }
export type ArenaFocus = { type: "BOOST" } | { type: "MOVE"; cardId: string; to: ArenaZone };
export interface ArenaAction { playerId: string; card: ArenaCard; zone: ArenaZone; focus?: ArenaFocus }
export type ArenaPlayerValues = Record<string, number>;

export function arenaRulesForTurn(turn: number): Record<ArenaZone, ArenaStat> {
	if (!Number.isInteger(turn) || turn < 1 || turn > ARENA_TURNS) throw new RangeError("Invalid arena turn");
	const stats: ArenaStat[] = ["attack", "defense", "power"];
	const shift = (turn - 1) % 3;
	return { LEFT: stats[(3 - shift) % 3]!, CENTER: stats[(4 - shift) % 3]!, RIGHT: stats[(5 - shift) % 3]! };
}

export function validateArenaAction(input: {
	turn: number; action: ArenaAction; board: ArenaPlacement[]; availableCards: ArenaCard[]; focus: number;
}): string | null {
	const { turn, action, board, availableCards, focus } = input;
	if (!ARENA_ZONES.includes(action.zone)) return "Invalid zone";
	if (!availableCards.some((card) => card.id === action.card.id)) return "Card is not in the deck";
	if (board.some((placement) => placement.card.id === action.card.id && placement.playerId === action.playerId)) return "Card already played";
	const focusAction = action.focus;
	if (focusAction) {
		if (focus < 1) return "Insufficient Focus";
		if (focusAction.type === "MOVE") {
			if (!ARENA_ZONES.includes(focusAction.to)) return "Invalid destination zone";
			const oldCard = board.find((placement) => placement.card.id === focusAction.cardId && placement.playerId === action.playerId);
			if (!oldCard) return "You may move only your own previously played card";
			if (oldCard.playedTurn >= turn) return "Cannot move a card played this turn";
			if (Math.abs(ARENA_ZONES.indexOf(oldCard.zone) - ARENA_ZONES.indexOf(focusAction.to)) !== 1) return "Move must target an adjacent zone";
		}
	}
	return null;
}

export function autoplayArenaAction(playerId: string, available: ArenaCard[], board: ArenaPlacement[]): ArenaAction {
	const unused = available.filter((card) => !board.some((placement) => placement.playerId === playerId && placement.card.id === card.id));
	const card = [...unused].sort((left, right) => left.id.localeCompare(right.id))[0];
	if (!card) throw new Error("No legal arena card available");
	const zones: ArenaZone[] = ["CENTER", "LEFT", "RIGHT"];
	const zone = zones.sort((left, right) => board.filter((entry) => entry.playerId === playerId && entry.zone === left).length - board.filter((entry) => entry.playerId === playerId && entry.zone === right).length)[0]!;
	return { playerId, card, zone };
}

export function resolveArenaTurn(input: { turn: number; players: [string, string]; board: ArenaPlacement[]; actions: [ArenaAction, ArenaAction] }) {
	const { turn, players, actions } = input;
	const rules = arenaRulesForTurn(turn);
	const board = input.board.map((placement) => ({ ...placement }));
	for (const action of actions) {
		const focusAction = action.focus;
		if (focusAction?.type === "MOVE") {
			const moved = board.find((placement) => placement.playerId === action.playerId && placement.card.id === focusAction.cardId);
			if (!moved) throw new Error("Invalid arena move");
			moved.zone = focusAction.to;
		}
		board.push({ playerId: action.playerId, card: action.card, zone: action.zone, playedTurn: turn });
	}
	const points: ArenaPlayerValues = { [players[0]]: 0, [players[1]]: 0 };
	const zoneWins: ArenaPlayerValues = { [players[0]]: 0, [players[1]]: 0 };
	const winningValues: ArenaPlayerValues = { [players[0]]: 0, [players[1]]: 0 };
	const zones = {} as Record<ArenaZone, { stat: ArenaStat; values: ArenaPlayerValues; winnerId: string | null }>;
	for (const zone of ARENA_ZONES) {
		const values: ArenaPlayerValues = { [players[0]]: 0, [players[1]]: 0 };
		for (const placement of board.filter((entry) => entry.zone === zone)) {
			const raw = placement.card[rules[zone]];
			const boosted = actions.some((action) => action.playerId === placement.playerId && action.card.id === placement.card.id && action.focus?.type === "BOOST");
			values[placement.playerId] = (values[placement.playerId] ?? 0) + (boosted ? Math.round(raw * 1.2) : raw);
		}
		const [first, second] = players;
		const winnerId = values[first]! === values[second]! ? null : values[first]! > values[second]! ? first : second;
		if (winnerId) {
			points[winnerId] = points[winnerId]! + 1;
			zoneWins[winnerId] = zoneWins[winnerId]! + 1;
			winningValues[winnerId] = winningValues[winnerId]! + values[winnerId]!;
		}
		zones[zone] = { stat: rules[zone], values, winnerId };
	}
	return { board, zones, points, zoneWins, winningValues };
}

export function arenaWinner(scores: ArenaPlayerValues, zonesWon: ArenaPlayerValues, winningValues: ArenaPlayerValues): string | null {
	const [first, second] = Object.keys(scores);
	if (!first || !second) throw new Error("Arena needs two players");
	for (const values of [scores, zonesWon, winningValues]) {
		if (values[first]! !== values[second]!) return values[first]! > values[second]! ? first : second;
	}
	return null;
}
