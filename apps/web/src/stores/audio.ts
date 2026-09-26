import type { Rarity } from "../lib/types";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SoundCue =
	| "tap"
	| "nav"
	| "drawer"
	| "packTear"
	| "cardSlide"
	| "cardFlip"
	| "cardPlay"
	| "rare"
	| "legendary"
	| "mythic"
	| "coin"
	| "battle"
	| "reward"
	| "success"
	| "complete"
	| "error"
	| "arenaPick"
	| "arenaTap"
	| "arenaMove"
	| "arenaPlace"
	| "arenaChip"
	| "arenaLock"
	| "arenaTimer";

export const SOUND_CUE_META: Array<{ id: SoundCue; label: string; description: string }> = [
	{ id: "tap", label: "Boutons", description: "clic tactile et validation légère" },
	{ id: "nav", label: "Navigation", description: "changement de page et onglets" },
	{ id: "drawer", label: "Menus", description: "ouverture des panneaux secondaires" },
	{ id: "packTear", label: "Paquet", description: "vraie déchirure papier/film" },
	{ id: "cardSlide", label: "Carte qui glisse", description: "frottement de papier/carton" },
	{ id: "cardFlip", label: "Carte retournée", description: "contact sec d'une vraie carte" },
	{ id: "cardPlay", label: "Carte jouée", description: "glisse courte puis pose sèche sur la table" },
	{ id: "rare", label: "Révélation rare", description: "chime réel de récompense" },
	{ id: "legendary", label: "Révélation légendaire", description: "variante plus grave et ample" },
	{ id: "mythic", label: "Révélation mythique", description: "variante lente et spectaculaire" },
	{ id: "coin", label: "Crédits", description: "vrai son de pièce sur une table" },
	{ id: "battle", label: "Combat", description: "impact enregistré" },
	{ id: "reward", label: "Récompenses", description: "chime de gain" },
	{ id: "success", label: "Confirmation", description: "validation sonore courte" },
	{ id: "complete", label: "Pack terminé", description: "son de tâche accomplie" },
	{ id: "error", label: "Erreur", description: "impact négatif court" },
	{ id: "arenaPick", label: "Arena : prise", description: "carte prise en main" },
	{ id: "arenaTap", label: "Arena : table", description: "sélection d'une zone du plateau" },
	{ id: "arenaMove", label: "Arena : mouvement", description: "carte déplacée" },
	{ id: "arenaPlace", label: "Arena : pose", description: "carte posée sur le feutre" },
	{ id: "arenaChip", label: "Arena : jeton", description: "Focus ou Influence" },
	{ id: "arenaLock", label: "Arena : validation", description: "choix verrouillé" },
	{ id: "arenaTimer", label: "Arena : chrono", description: "fin imminente du tour" },
];

const DEFAULT_SOUND_ENABLED = Object.fromEntries(SOUND_CUE_META.map(({ id }) => [id, true])) as Record<SoundCue, boolean>;

interface AudioState {
	master: number;
	sfx: number;
	muted: boolean;
	sfxEnabled: boolean;
	sounds: Record<SoundCue, boolean>;
	setMaster(value: number): void;
	setSfx(value: number): void;
	setSfxEnabled(value: boolean): void;
	setSoundEnabled(kind: SoundCue, value: boolean): void;
	toggleMute(): void;
	resetAudio(): void;
}

const defaults = {
	master: 0.72,
	sfx: 0.82,
	muted: false,
	sfxEnabled: true,
};

export const useAudioStore = create<AudioState>()(
	persist(
		(set) => ({
			...defaults,
			sounds: { ...DEFAULT_SOUND_ENABLED },
			setMaster: (master) => set({ master }),
			setSfx: (sfx) => set({ sfx }),
			setSfxEnabled: (sfxEnabled) => set({ sfxEnabled }),
			setSoundEnabled: (kind, value) => set((state) => ({ sounds: { ...state.sounds, [kind]: value } })),
			toggleMute: () => set((state) => ({ muted: !state.muted })),
			resetAudio: () => set({ ...defaults, sounds: { ...DEFAULT_SOUND_ENABLED } }),
		}),
		{
			name: "wikicard-audio",
			version: 5,
			merge: (persisted, current) => {
				const saved = (persisted ?? {}) as Partial<AudioState>;
				return {
					...current,
					master: typeof saved.master === "number" ? saved.master : current.master,
					sfx: typeof saved.sfx === "number" ? saved.sfx : current.sfx,
					muted: typeof saved.muted === "boolean" ? saved.muted : current.muted,
					sfxEnabled: typeof saved.sfxEnabled === "boolean" ? saved.sfxEnabled : current.sfxEnabled,
					sounds: { ...DEFAULT_SOUND_ENABLED, ...(saved.sounds ?? {}) },
				};
			},
		}
	)
);

const OGA = "https://opengameart.org/sites/default/files";
const BASE_URL = "https://github.com/romainsimon/uisfx/raw/refs/heads/main/packages/uisfx/sounds/cinematic";
const AUDIO_URL = "/audio";

const LOCAL_VARIANTS = {
	packOpen: [1, 2].map((index) => `${AUDIO_URL}/cards-pack-open-${index}.ogg`),
	cardSlide: Array.from({ length: 8 }, (_, index) => `${AUDIO_URL}/card-slide-${index + 1}.ogg`),
	cardTakeOut: [1, 2].map((index) => `${AUDIO_URL}/cards-pack-take-out-${index}.ogg`),
} as const;

const SOUND_FILES: Record<SoundCue, string | readonly string[]> = {
	tap: `${OGA}/click.wav`,
	nav: `${OGA}/click.wav`,
	drawer: `${OGA}/paper_sound_-_4.mp3`,
	packTear: LOCAL_VARIANTS.packOpen,
	cardSlide: LOCAL_VARIANTS.cardSlide,
	cardFlip: LOCAL_VARIANTS.cardTakeOut,
	cardPlay: LOCAL_VARIANTS.cardTakeOut,
	rare: `${BASE_URL}/bonus.mp3`,
	legendary: `${BASE_URL}/achievement.mp3`,
	mythic: `${BASE_URL}/level-up.mp3`,
	coin: `${OGA}/coin_drop_0.mp3`,
	battle: `${BASE_URL}/reaction.mp3`,
	reward: `${OGA}/completetask_0.mp3`,
	success: `${OGA}/completetask_0.mp3`,
	complete: `${OGA}/completetask_0.mp3`,
	error: `${BASE_URL}/error.mp3`,
	arenaPick: "/battle/audio/card-pick.ogg",
	arenaTap: "/battle/audio/wood-tap.ogg",
	arenaMove: "/battle/audio/card-move.ogg",
	arenaPlace: "/battle/audio/card-place.ogg",
	arenaChip: "/battle/audio/chip-place.ogg",
	arenaLock: "/battle/audio/lock.ogg",
	arenaTimer: "/battle/audio/timer.ogg",
};

const CUE_MIX: Record<SoundCue, { volume: number; rate: number }> = {
	tap: { volume: 0.34, rate: 1.18 },
	nav: { volume: 0.28, rate: 0.98 },
	drawer: { volume: 0.3, rate: 0.92 },
	packTear: { volume: 0.82, rate: 0.96 },
	cardSlide: { volume: 0.52, rate: 1 },
	cardFlip: { volume: 0.58, rate: 1.08 },
	cardPlay: { volume: 0.5, rate: 0.92 },
	rare: { volume: 0.58, rate: 1.08 },
	legendary: { volume: 0.74, rate: 0.86 },
	mythic: { volume: 0.88, rate: 0.7 },
	coin: { volume: 0.66, rate: 1 },
	battle: { volume: 0.64, rate: 0.92 },
	reward: { volume: 0.7, rate: 1.15 },
	success: { volume: 0.42, rate: 1.3 },
	complete: { volume: 0.72, rate: 0.94 },
	error: { volume: 0.48, rate: 0.82 },
	arenaPick: { volume: 0.28, rate: 1 },
	arenaTap: { volume: 0.24, rate: 1 },
	arenaMove: { volume: 0.32, rate: 1 },
	arenaPlace: { volume: 0.38, rate: 1 },
	arenaChip: { volume: 0.35, rate: 1 },
	arenaLock: { volume: 0.28, rate: 1 },
	arenaTimer: { volume: 0.18, rate: 1 },
};

const templates = new Map<string, HTMLAudioElement>();
const lastVariant = new Map<SoundCue, string>();

function clamp(value: number, min = 0, max = 1) {
	return Math.max(min, Math.min(max, value));
}

function canUseAudio() {
	return typeof Audio !== "undefined";
}

function templateFor(src: string) {
	if (!canUseAudio()) return null;
	const cached = templates.get(src);
	if (cached) return cached;
	const audio = new Audio(src);
	audio.preload = "auto";
	templates.set(src, audio);
	return audio;
}

function sourceFor(kind: SoundCue) {
	const sources = SOUND_FILES[kind];
	if (typeof sources === "string") return sources;
	if (sources.length === 1) return sources[0] ?? "";

	const previous = lastVariant.get(kind);
	const available = sources.filter((source) => source !== previous);
	const source = available[Math.floor(Math.random() * available.length)] ?? sources[0] ?? "";
	lastVariant.set(kind, source);
	return source;
}

function cueAllowed(kind: SoundCue) {
	const state = useAudioStore.getState();
	return !state.muted && state.sfxEnabled && state.master > 0 && state.sfx > 0 && state.sounds[kind] !== false;
}

function sfxVolume(kind: SoundCue) {
	const state = useAudioStore.getState();
	return clamp(state.master * state.sfx * CUE_MIX[kind].volume);
}

function playSample(kind: SoundCue, delay = 0) {
	if (!cueAllowed(kind)) return;
	const template = templateFor(sourceFor(kind));
	if (!template) return;

	const start = () => {
		if (!cueAllowed(kind)) return;
		const player = template.cloneNode(true) as HTMLAudioElement;
		player.volume = sfxVolume(kind);
		player.playbackRate = CUE_MIX[kind].rate;
		player.preservesPitch = false;
		void player.play().catch(() => {});
	};

	if (delay > 0 && typeof window !== "undefined") window.setTimeout(start, delay);
	else start();
}

export function playTone(kind: SoundCue) {
	if (kind === "cardPlay") {
		playSample("cardSlide");
		playSample("cardFlip", 72);
		return;
	}

	playSample(kind);

	if (kind === "legendary") {
		playSample("coin", 85);
	} else if (kind === "mythic") {
		playSample("coin", 70);
		playSample("complete", 145);
	} else if (kind === "reward") {
		playSample("coin", 65);
	}
}

export function playRevealTone(rarity: Rarity) {
	if (rarity === "MYTHIC") return playTone("mythic");
	if (rarity === "LEGENDARY") return playTone("legendary");
	if (rarity === "RARE" || rarity === "ULTRA_RARE") return playTone("rare");
}

export function playCardReveal(rarity: Rarity, firstInPack = false) {
	if (!firstInPack) playTone("cardSlide");
	if (typeof window === "undefined") return;
	window.setTimeout(
		() => {
			playTone("cardFlip");
			playRevealTone(rarity);
		},
		firstInPack ? 135 : 95
	);
}

function preloadAssets() {
	if (!canUseAudio()) return;
	for (const source of Object.values(SOUND_FILES)) {
		const sources = typeof source === "string" ? [source] : source;
		for (const src of sources) templateFor(src)?.load();
	}
}

export async function unlockAudio() {
	preloadAssets();
}
