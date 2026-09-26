import type { Placement } from "./types";

/** A first snapshot reconstructs the board instantly; only subsequent updates animate. */
export function newPlacements(previous: Placement[] | null, next: Placement[]): string[] {
	if (!previous) return [];
	const existing = new Set(previous.map((placement) => `${placement.playerId}:${placement.card.id}`));
	return next.filter((placement) => !existing.has(`${placement.playerId}:${placement.card.id}`)).map((placement) => `${placement.playerId}:${placement.card.id}`);
}
