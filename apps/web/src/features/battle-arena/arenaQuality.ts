export type ArenaQuality = "FULL" | "REDUCED" | "2D";

export function chooseArenaQuality(device: {
	webgl: boolean; reducedMotion: boolean; width: number; cores: number; memory?: number; preference?: ArenaQuality | null;
}): ArenaQuality {
	if (!device.webgl) return "2D";
	if (device.preference) return device.preference;
	if (device.reducedMotion || device.width < 650 || device.cores < 6 || (device.memory !== undefined && device.memory < 4)) return "REDUCED";
	return "FULL";
}

export function detectArenaQuality(preference?: ArenaQuality | null): ArenaQuality {
	let webgl = false;
	try {
		const canvas = document.createElement("canvas");
		webgl = Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
	} catch {
		webgl = false;
	}
	return chooseArenaQuality({
		webgl, reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
		width: window.innerWidth, cores: navigator.hardwareConcurrency || 4,
		...((navigator as Navigator & { deviceMemory?: number }).deviceMemory !== undefined ? { memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory } : {}),
		...(preference ? { preference } : {}),
	});
}
