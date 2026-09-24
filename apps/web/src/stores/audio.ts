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
  { id: "drawer", label: "Menus", description: "ouverture des panneaux" },
  { id: "packTear", label: "Paquet", description: "film, déchirure et impact d'ouverture" },
  { id: "cardSlide", label: "Carte qui glisse", description: "papier/carton qui sort du paquet" },
  { id: "cardFlip", label: "Carte retournée", description: "flick sec lors d'une inspection" },
  { id: "rare", label: "Révélation rare", description: "accent lumineux pour rare/ultra rare" },
  { id: "legendary", label: "Révélation légendaire", description: "stinger doré plus ample" },
  { id: "mythic", label: "Révélation mythique", description: "stinger le plus spectaculaire" },
  { id: "coin", label: "Crédits", description: "enchères, achats et transactions" },
  { id: "battle", label: "Combat", description: "impact, défi et carte jouée" },
  { id: "reward", label: "Récompenses", description: "quête récupérée et gain important" },
  { id: "success", label: "Confirmation", description: "action réussie" },
  { id: "complete", label: "Pack terminé", description: "accord de fin de tirage" },
  { id: "error", label: "Erreur", description: "retour négatif court" },
];

const DEFAULT_SOUND_ENABLED = Object.fromEntries(SOUND_CUE_META.map(({ id }) => [id, true])) as Record<SoundCue, boolean>;

interface AudioState {
  master: number;
  music: number;
  ambience: number;
  sfx: number;
  muted: boolean;
  musicEnabled: boolean;
  ambienceEnabled: boolean;
  sfxEnabled: boolean;
  sounds: Record<SoundCue, boolean>;
  setMaster(value: number): void;
  setMusic(value: number): void;
  setAmbience(value: number): void;
  setSfx(value: number): void;
  setMusicEnabled(value: boolean): void;
  setAmbienceEnabled(value: boolean): void;
  setSfxEnabled(value: boolean): void;
  setSoundEnabled(kind: SoundCue, value: boolean): void;
  toggleMute(): void;
  resetAudio(): void;
}

const defaults = {
  master: 0.72,
  music: 0.34,
  ambience: 0.22,
  sfx: 0.82,
  muted: false,
  musicEnabled: true,
  ambienceEnabled: true,
  sfxEnabled: true,
};

export const useAudioStore = create<AudioState>()(persist((set) => ({
  ...defaults,
  sounds: { ...DEFAULT_SOUND_ENABLED },
  setMaster: (master) => set({ master }),
  setMusic: (music) => set({ music }),
  setAmbience: (ambience) => set({ ambience }),
  setSfx: (sfx) => set({ sfx }),
  setMusicEnabled: (musicEnabled) => set({ musicEnabled }),
  setAmbienceEnabled: (ambienceEnabled) => set({ ambienceEnabled }),
  setSfxEnabled: (sfxEnabled) => set({ sfxEnabled }),
  setSoundEnabled: (kind, value) => set((state) => ({ sounds: { ...state.sounds, [kind]: value } })),
  toggleMute: () => set((state) => ({ muted: !state.muted })),
  resetAudio: () => set({ ...defaults, sounds: { ...DEFAULT_SOUND_ENABLED } }),
}), {
  name: "wikicard-audio",
  version: 2,
  merge: (persisted, current) => {
    const saved = (persisted ?? {}) as Partial<AudioState>;
    return {
      ...current,
      ...saved,
      sounds: { ...DEFAULT_SOUND_ENABLED, ...(saved.sounds ?? {}) },
    };
  },
}));

interface AudioGraph {
  context: AudioContext;
  master: GainNode;
  sfx: GainNode;
  music: GainNode;
  ambience: GainNode;
  compressor: DynamicsCompressorNode;
}

let graph: AudioGraph | null = null;
let musicTimer: number | null = null;
let musicStep = 0;
let ambienceSource: AudioBufferSourceNode | null = null;
let ambienceFilter: BiquadFilterNode | null = null;
let unlocked = false;

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function ensureGraph() {
  if (graph) return graph;
  if (typeof AudioContext === "undefined") return null;
  const context = new AudioContext();
  const master = context.createGain();
  const sfx = context.createGain();
  const music = context.createGain();
  const ambience = context.createGain();
  const compressor = context.createDynamicsCompressor();

  compressor.threshold.value = -17;
  compressor.knee.value = 13;
  compressor.ratio.value = 3.8;
  compressor.attack.value = .004;
  compressor.release.value = .18;

  sfx.connect(master);
  music.connect(master);
  ambience.connect(master);
  master.connect(compressor).connect(context.destination);
  graph = { context, master, sfx, music, ambience, compressor };
  applyMix();
  return graph;
}

function rampGain(node: GainNode, value: number, seconds = .05) {
  const now = node.context.currentTime;
  node.gain.cancelScheduledValues(now);
  node.gain.setTargetAtTime(Math.max(.0001, value), now, seconds);
}

function applyMix() {
  if (!graph) return;
  const state = useAudioStore.getState();
  const muted = state.muted || state.master <= 0;
  rampGain(graph.master, muted ? .0001 : clamp(state.master), .035);
  rampGain(graph.sfx, !state.sfxEnabled ? .0001 : clamp(state.sfx), .025);
  rampGain(graph.music, !state.musicEnabled ? .0001 : clamp(state.music) * .33, .18);
  rampGain(graph.ambience, !state.ambienceEnabled ? .0001 : clamp(state.ambience) * .24, .22);
}

function randomNoiseBuffer(audio: AudioContext, duration: number, brown = false) {
  const length = Math.max(1, Math.floor(audio.sampleRate * duration));
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    last = brown ? (last + .022 * white) / 1.022 : white;
    data[i] = brown ? last * 3.3 : white;
  }
  return buffer;
}

function note(
  audio: AudioContext,
  destination: AudioNode,
  frequency: number,
  delay: number,
  duration: number,
  wave: OscillatorType = "sine",
  level = .16,
  sweep?: number,
  detune = 0,
) {
  const start = audio.currentTime + .008 + delay;
  const oscillator = audio.createOscillator();
  const envelope = audio.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(Math.max(20, frequency), start);
  oscillator.detune.value = detune;
  if (sweep && sweep > 0) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, sweep), start + duration);
  envelope.gain.setValueAtTime(.0001, start);
  envelope.gain.exponentialRampToValueAtTime(Math.max(.001, level), start + Math.min(.015, duration * .18));
  envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
  oscillator.connect(envelope).connect(destination);
  oscillator.start(start);
  oscillator.stop(start + duration + .03);
}

function noise(
  audio: AudioContext,
  destination: AudioNode,
  delay: number,
  duration: number,
  level: number,
  fromHz: number,
  toHz = fromHz,
  type: BiquadFilterType = "bandpass",
  q = .8,
) {
  const start = audio.currentTime + .008 + delay;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const envelope = audio.createGain();
  source.buffer = randomNoiseBuffer(audio, duration);
  filter.type = type;
  filter.frequency.setValueAtTime(fromHz, start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, toHz), start + duration);
  filter.Q.value = q;
  envelope.gain.setValueAtTime(.0001, start);
  envelope.gain.linearRampToValueAtTime(level, start + Math.min(.014, duration * .14));
  envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
  source.connect(filter).connect(envelope).connect(destination);
  source.start(start);
  source.stop(start + duration + .02);
}

function sparkle(audio: AudioContext, destination: AudioNode, base: number, count: number, delay = 0, level = .09) {
  const ratios = [1, 1.25, 1.5, 2, 2.5];
  for (let index = 0; index < count; index += 1) {
    note(audio, destination, base * ratios[index % ratios.length]!, delay + index * .052, .16 + index * .024, "sine", Math.max(.025, level - index * .009));
  }
}

function cueAllowed(kind: SoundCue) {
  const state = useAudioStore.getState();
  return !state.muted && state.sfxEnabled && state.master > 0 && state.sfx > 0 && state.sounds[kind] !== false;
}

export function playTone(kind: SoundCue) {
  if (!cueAllowed(kind)) return;
  const current = ensureGraph();
  if (!current) return;
  const { context: audio, sfx: output } = current;
  if (audio.state === "suspended") void audio.resume().catch(() => {});

  if (kind === "tap") {
    noise(audio, output, 0, .035, .07, 2500, 3600, "bandpass", 1.2);
    note(audio, output, 235, 0, .055, "triangle", .055, 195);
    return;
  }

  if (kind === "nav") {
    noise(audio, output, 0, .07, .05, 1200, 2600, "bandpass", .6);
    note(audio, output, 390, .006, .075, "triangle", .07, 470);
    note(audio, output, 690, .048, .11, "sine", .06, 820);
    return;
  }

  if (kind === "drawer") {
    noise(audio, output, 0, .16, .065, 650, 2200, "bandpass", .5);
    note(audio, output, 170, .01, .14, "triangle", .07, 235);
    return;
  }

  if (kind === "packTear") {
    noise(audio, output, 0, .28, .28, 5200, 1200, "highpass", .4);
    for (let i = 0; i < 8; i += 1) {
      noise(audio, output, .035 + i * .025, .055, .065 - i * .004, 1800 + i * 210, 4200 - i * 170, "bandpass", 1.4);
    }
    note(audio, output, 92, .12, .28, "triangle", .21, 58);
    note(audio, output, 410, .205, .11, "sine", .06, 560);
    return;
  }

  if (kind === "cardSlide") {
    noise(audio, output, 0, .18, .16, 650, 3200, "bandpass", .65);
    noise(audio, output, .045, .11, .07, 2500, 5600, "highpass", .35);
    note(audio, output, 150, .03, .12, "triangle", .055, 115);
    return;
  }

  if (kind === "cardFlip") {
    noise(audio, output, 0, .075, .13, 1700, 4800, "bandpass", 1.1);
    noise(audio, output, .045, .05, .08, 5200, 2600, "highpass", .7);
    note(audio, output, 205, .045, .08, "triangle", .075, 142);
    return;
  }

  if (kind === "coin") {
    [1318.5, 1977.75, 2637].forEach((frequency, index) => {
      note(audio, output, frequency, index * .045, .22 + index * .045, "sine", .075 - index * .012);
      note(audio, output, frequency * 1.006, index * .045, .18, "sine", .025, undefined, 5);
    });
    return;
  }

  if (kind === "battle") {
    noise(audio, output, 0, .13, .15, 900, 2400, "bandpass", .7);
    noise(audio, output, .025, .09, .075, 4700, 2800, "highpass", .5);
    note(audio, output, 74, 0, .34, "triangle", .22, 48);
    note(audio, output, 220, .045, .16, "square", .035, 145);
    return;
  }

  if (kind === "error") {
    note(audio, output, 270, 0, .13, "triangle", .09, 214);
    note(audio, output, 205, .085, .17, "triangle", .08, 164);
    return;
  }

  if (kind === "success") {
    note(audio, output, 523.25, 0, .18, "triangle", .08);
    note(audio, output, 783.99, .07, .25, "sine", .09);
    return;
  }

  if (kind === "reward") {
    noise(audio, output, 0, .08, .06, 4300, 6500, "highpass", .3);
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => note(audio, output, frequency, index * .06, .34 + index * .03, "sine", .105 - index * .012));
    sparkle(audio, output, 1567.98, 4, .19, .075);
    return;
  }

  if (kind === "complete") {
    [392, 523.25, 659.25].forEach((frequency, index) => note(audio, output, frequency, index * .05, .4, "sine", .085));
    note(audio, output, 1046.5, .18, .4, "sine", .07, 1174.66);
    sparkle(audio, output, 1318.5, 3, .24, .055);
    return;
  }

  noise(audio, output, 0, .09, .075, 2800, 5200, "bandpass", .7);

  if (kind === "rare") {
    note(audio, output, 523.25, .015, .23, "triangle", .09);
    note(audio, output, 659.25, .082, .31, "sine", .10);
    note(audio, output, 783.99, .155, .38, "sine", .085);
    sparkle(audio, output, 1046.5, 2, .22, .05);
    return;
  }

  if (kind === "legendary") {
    note(audio, output, 146.83, 0, .52, "triangle", .15, 110);
    [392, 587.33, 783.99, 1174.66].forEach((frequency, index) => note(audio, output, frequency, .035 + index * .085, .46 + index * .04, "sine", .10));
    sparkle(audio, output, 1567.98, 5, .22, .065);
    noise(audio, output, .18, .34, .05, 4200, 7600, "highpass", .3);
    return;
  }

  note(audio, output, 98, 0, .76, "triangle", .17, 61.74);
  [261.63, 392, 523.25, 783.99, 1046.5].forEach((frequency, index) => {
    note(audio, output, frequency, .025 + index * .09, .62 + index * .045, "sine", .10);
    if (index > 1) note(audio, output, frequency * 1.5, .06 + index * .09, .36, "sine", .04);
  });
  sparkle(audio, output, 1567.98, 6, .30, .07);
  noise(audio, output, .16, .54, .055, 4300, 8800, "highpass", .3);
}

export function playRevealTone(rarity: Rarity) {
  if (rarity === "MYTHIC") return playTone("mythic");
  if (rarity === "LEGENDARY") return playTone("legendary");
  if (rarity === "RARE" || rarity === "ULTRA_RARE") return playTone("rare");
}

export function playCardReveal(rarity: Rarity, firstInPack = false) {
  if (!firstInPack) playTone("cardSlide");
  window.setTimeout(() => {
    playTone("cardFlip");
    playRevealTone(rarity);
  }, firstInPack ? 135 : 95);
}

function schedulePad(audio: AudioContext, destination: AudioNode, chord: number[], delay: number) {
  const start = audio.currentTime + delay;
  chord.forEach((frequency, index) => {
    const oscillator = audio.createOscillator();
    const overtone = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const envelope = audio.createGain();

    oscillator.type = index === 0 ? "triangle" : "sine";
    oscillator.frequency.value = frequency;
    overtone.type = "sine";
    overtone.frequency.value = frequency * 2;
    overtone.detune.value = index * 3 - 4;
    filter.type = "lowpass";
    filter.frequency.value = 900 + index * 180;
    filter.Q.value = .25;

    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(.035 - index * .005, start + 1.35);
    envelope.gain.setValueAtTime(.028 - index * .004, start + 4.2);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + 6.8);

    oscillator.connect(filter);
    overtone.connect(filter);
    filter.connect(envelope).connect(destination);
    oscillator.start(start);
    overtone.start(start);
    oscillator.stop(start + 6.9);
    overtone.stop(start + 6.9);
  });
}

function musicTick() {
  if (!graph || graph.context.state !== "running") return;
  const state = useAudioStore.getState();
  if (state.muted || !state.musicEnabled || state.music <= 0 || document.hidden) return;
  const chords = [
    [110, 164.81, 220],
    [98, 146.83, 196],
    [130.81, 196, 261.63],
    [87.31, 130.81, 174.61],
  ];
  const chord = chords[musicStep % chords.length]!;
  schedulePad(graph.context, graph.music, chord, .04);
  if (musicStep % 2 === 1) {
    note(graph.context, graph.music, chord[1]! * 4, 1.25, 1.4, "sine", .027);
    note(graph.context, graph.music, chord[2]! * 3, 3.35, 1.1, "sine", .022);
  }
  musicStep += 1;
}

function startMusic() {
  if (musicTimer !== null || typeof window === "undefined") return;
  musicTick();
  musicTimer = window.setInterval(musicTick, 5900);
}

function stopMusic() {
  if (musicTimer === null || typeof window === "undefined") return;
  window.clearInterval(musicTimer);
  musicTimer = null;
}

function startAmbience() {
  if (!graph || ambienceSource) return;
  const { context: audio, ambience } = graph;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const shelf = audio.createBiquadFilter();
  const gain = audio.createGain();

  source.buffer = randomNoiseBuffer(audio, 3.2, true);
  source.loop = true;
  filter.type = "lowpass";
  filter.frequency.value = 720;
  filter.Q.value = .35;
  shelf.type = "highpass";
  shelf.frequency.value = 48;
  gain.gain.value = .34;

  source.connect(filter).connect(shelf).connect(gain).connect(ambience);
  source.start();
  ambienceSource = source;
  ambienceFilter = filter;
}

function stopAmbience() {
  if (!ambienceSource) return;
  try { ambienceSource.stop(); } catch {}
  ambienceSource.disconnect();
  ambienceFilter?.disconnect();
  ambienceSource = null;
  ambienceFilter = null;
}

export function syncAudioEngine() {
  applyMix();
  if (!unlocked || !graph) return;
  const state = useAudioStore.getState();
  if (!state.muted && state.musicEnabled && state.music > 0) startMusic();
  else stopMusic();
  if (!state.muted && state.ambienceEnabled && state.ambience > 0) startAmbience();
  else stopAmbience();
}

export async function unlockAudio() {
  const current = ensureGraph();
  if (!current) return;
  if (current.context.state === "suspended") {
    try { await current.context.resume(); } catch { return; }
  }
  unlocked = true;
  syncAudioEngine();
}

useAudioStore.subscribe(() => syncAudioEngine());
