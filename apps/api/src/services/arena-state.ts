/** An arena snapshot must be constructed for exactly one authenticated viewer. */
export function arenaPlayerView<T extends { id: string; userId: string }>(player: T, viewerId: string, ownDeck: unknown) {
	// The live Focus value can disclose a sealed Boost or Move before the turn resolves.
	return player.userId === viewerId ? { ...player, deck: ownDeck } : { id: player.id, userId: player.userId, deck: null };
}

export function buildArenaSnapshot(input: {
	viewerId: string;
	opponentId: string;
	turn: number;
	deadline: Date | null;
	actions: Array<{ userId: string; cardInstanceId: string; zone: string; focusType?: string | null; moveCardInstanceId?: string | null; moveTo?: string | null }>;
	scoutUsed: boolean;
	board: unknown[];
	scores: Record<string, number>;
	focus: number;
}) {
	const own = input.actions.find((action) => action.userId === input.viewerId);
	const opponent = input.actions.find((action) => action.userId === input.opponentId);
	return {
		turn: input.turn,
		deadline: input.deadline?.toISOString() ?? null,
		board: input.board,
		scores: input.scores,
		focus: input.focus,
		ownAction: own ? {
			cardInstanceId: own.cardInstanceId,
			zone: own.zone,
			focus: own.focusType ? { type: own.focusType, cardId: own.moveCardInstanceId, to: own.moveTo } : null,
		} : null,
		opponentReady: Boolean(opponent),
		scoutUsed: input.scoutUsed,
		scoutZone: input.scoutUsed && opponent ? opponent.zone : null,
	};
}
