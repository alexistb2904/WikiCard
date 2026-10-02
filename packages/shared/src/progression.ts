export const XP_PER_LEVEL = 100;

export function levelFromXp(xp: number): number {
	const safeXp = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
	return Math.floor(safeXp / XP_PER_LEVEL) + 1;
}

export function xpProgress(xp: number) {
	const safeXp = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
	const level = levelFromXp(safeXp);
	const currentLevelStart = (level - 1) * XP_PER_LEVEL;
	const nextLevelAt = level * XP_PER_LEVEL;
	return {
		level,
		currentLevelStart,
		nextLevelAt,
		current: safeXp - currentLevelStart,
		required: XP_PER_LEVEL,
	};
}
