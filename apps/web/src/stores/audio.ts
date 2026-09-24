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
  | "rare"
  | "legendary"
  | "mythic"
  | "coin"
  | "battle"
  | "reward"
  | "success"
  | "complete"
  | "error";

export const SOUND_CUE_META: Array<{ id: SoundCue; label: string; description: string }> = [
  { id: "tap", label: "Boutons", description: "clic tactile et validation légère" },
  { id: "nav", label: "Navigation", description: "changement de page et onglets" },
  { id: "drawer", label: "Menus", description: "papier léger à l'ouverture des panneaux" },
  { id: "packTear", label: "Paquet", description: "vraie déchirure papier/film" },
  { id: "cardSlide", label: "Carte qui glisse", description: "frottement de papier/carton" },
  { id: "cardFlip", label: "Carte retournée", description: "contact sec d'une vraie carte" },
  { id: "rare", label: "Révélation rare", description: "chime réel de récompense" },
  { id: "legendary", label: "Révélation légendaire", description: "variante plus grave et ample" },
  { id: "mythic", label: "Révélation mythique", description: "variante lente et spectaculaire" },
  { id: "coin", label: "Crédits", description: "vrai son de pièce sur une table" },
  { id: "battle", label: "Combat", description: "impact enregistré" },
  { id: "reward", label: "Récompenses", description: "chime de gain" },
  { id: "success", label: "Confirmation", description: "validation sonore courte" },
  { id: "complete", label: "Pack terminé", description: "son de tâche accomplie" },
  { id: "error", label: "Erreur", description: "impact négatif court" },
];

const DEFAULT_SOUND_ENABLED = Object.fromEntries(SOUND_CUE_META.map(({ id }) => [id, true])) as Record<SoundCue, boolean>;

interface AudioState {
  master: number;
  music: number;
  sfx: number;
  muted: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  sounds: Record<SoundCue, boolean>;
  setMaster(value: number): void;
  setMusic(value: number): void;
  setSfx(value: number): void;
  setMusicEnabled(value: boolean): void;
  setSfxEnabled(value: boolean): void;
  setSoundEnabled(kind: SoundCue, value: boolean): void;
  toggleMute(): void;
  resetAudio(): void;
}

const defaults = {
  master: 0.72,
  music: 0.36,
  sfx: 0.82,
  muted: false,
  musicEnabled: true,
  sfxEnabled: true,
};

export const useAudioStore = create<AudioState>()(persist((set) => ({
  ...defaults,
  sounds: { ...DEFAULT_SOUND_ENABLED },
  setMaster: (master) => set({ master }),
  setMusic: (music) => set({ music }),
  setSfx: (sfx) => set({ sfx }),
  setMusicEnabled: (musicEnabled) => set({ musicEnabled }),
  setSfxEnabled: (sfxEnabled) => set({ sfxEnabled }),
  setSoundEnabled: (kind, value) => set((state) => ({ sounds: { ...state.sounds, [kind]: value } })),
  toggleMute: () => set((state) => ({ muted: !state.muted })),
  resetAudio: () => set({ ...defaults, sounds: { ...DEFAULT_SOUND_ENABLED } }),
}), {
  name: "wikicard-audio",
  version: 4,
  merge: (persisted, current) => {
    const saved = (persisted ?? {}) as Partial<AudioState>;
    return {
      ...current,
      ...saved,
      sounds: { ...DEFAULT_SOUND_ENABLED, ...(saved.sounds ?? {}) },
    };
  },
}));

const OGA = "https://opengameart.org/sites/default/files";

export const MUSIC_FILE = `${OGA}/fast_background.mp3`;

const SOUND_FILES: Record<SoundCue, string> = {
  tap: `${OGA}/click.wav`,
  nav: `${OGA}/click.wav`,
  drawer: `${OGA}/paper_sound_-_4.mp3`,
  packTear: `${OGA}/paper_ripped_-_1.mp3`,
  cardSlide: `${OGA}/paper_sound_-_1.mp3`,
  cardFlip: `${OGA}/contact1.wav`,
  rare: `${OGA}/completetask_0.mp3`,
  legendary: `${OGA}/completetask_0.mp3`,
  mythic: `${OGA}/completetask_0.mp3`,
  coin: `${OGA}/coin_drop_0.mp3`,
  battle: `${OGA}/attack_hit.mp3`,
  reward: `${OGA}/completetask_0.mp3`,
  success: `${OGA}/completetask_0.mp3`,
  complete: `${OGA}/completetask_0.mp3`,
  error: `${OGA}/playerhit.mp3`,
};

const CUE_MIX: Record<SoundCue, { volume: number; rate: number }> = {
  tap: { volume: .34, rate: 1.18 },
  nav: { volume: .28, rate: .98 },
  drawer: { volume: .30, rate: .92 },
  packTear: { volume: .82, rate: .96 },
  cardSlide: { volume: .52, rate: 1 },
  cardFlip: { volume: .58, rate: 1.08 },
  rare: { volume: .58, rate: 1.08 },
  legendary: { volume: .74, rate: .86 },
  mythic: { volume: .88, rate: .70 },
  coin: { volume: .66, rate: 1 },
  battle: { volume: .64, rate: .92 },
  reward: { volume: .70, rate: 1.15 },
  success: { volume: .42, rate: 1.30 },
  complete: { volume: .72, rate: .94 },
  error: { volume: .48, rate: .82 },
};

let musicElement: HTMLAudioElement | null = null;
let unlocked = false;
const templates = new Map<string, HTMLAudioElement>();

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
  const template = templateFor(SOUND_FILES[kind]);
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
  window.setTimeout(() => {
    playTone("cardFlip");
    playRevealTone(rarity);
  }, firstInPack ? 135 : 95);
}

function ensureMusic() {
  if (musicElement || !canUseAudio()) return musicElement;
  musicElement = new Audio(MUSIC_FILE);
  musicElement.preload = "auto";
  musicElement.loop = true;
  return musicElement;
}

function preloadAssets() {
  if (!canUseAudio()) return;
  templateFor(MUSIC_FILE)?.load();
  for (const src of new Set(Object.values(SOUND_FILES))) templateFor(src)?.load();
}

export function syncAudioEngine() {
  const music = ensureMusic();
  if (!music) return;
  const state = useAudioStore.getState();
  music.volume = clamp(state.master * state.music * .58);

  const shouldPlay = unlocked
    && !document.hidden
    && !state.muted
    && state.musicEnabled
    && state.master > 0
    && state.music > 0;

  if (shouldPlay) {
    if (music.paused) void music.play().catch(() => {});
  } else if (!music.paused) {
    music.pause();
  }
}

export async function unlockAudio() {
  if (!canUseAudio()) return;
  unlocked = true;
  preloadAssets();
  syncAudioEngine();
}

useAudioStore.subscribe(() => syncAudioEngine());
