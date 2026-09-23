import type { Rarity } from "../lib/types";
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface AudioState {
  master: number;
  music: number;
  sfx: number;
  muted: boolean;
  setMaster(value: number): void;
  setMusic(value: number): void;
  setSfx(value: number): void;
  toggleMute(): void;
}

export const useAudioStore = create<AudioState>()(persist((set) => ({
  master: 0.72,
  music: 0.45,
  sfx: 0.78,
  muted: false,
  setMaster: (master) => set({ master }),
  setMusic: (music) => set({ music }),
  setSfx: (sfx) => set({ sfx }),
  toggleMute: () => set((state) => ({ muted: !state.muted })),
}), { name: "wikicard-audio" }));

type Sound = "hover" | "open" | "rare" | "legendary" | "mythic" | "success";
let context: AudioContext | undefined;
function audioContext() {
  if (typeof AudioContext === "undefined") return null;
  return context ??= new AudioContext();
}

export function playTone(kind: Sound) {
  const { master, sfx, muted } = useAudioStore.getState();
  if (muted || master <= 0 || sfx <= 0) return;
  const audio = audioContext();
  if (!audio) return;
  if (audio.state === "suspended") void audio.resume().catch(() => {});
  const output = audio.createGain();
  output.gain.value = Math.min(0.2, master * sfx * 0.15);
  output.connect(audio.destination);
  const start = audio.currentTime + 0.008;

  function note(frequency: number, delay: number, duration: number, wave: OscillatorType = "sine", level = 0.35, sweep?: number) {
    const oscillator = audio!.createOscillator();
    const envelope = audio!.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, start + delay);
    if (sweep) oscillator.frequency.exponentialRampToValueAtTime(sweep, start + delay + duration);
    envelope.gain.setValueAtTime(0.0001, start + delay);
    envelope.gain.exponentialRampToValueAtTime(level, start + delay + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + delay + duration);
    oscillator.connect(envelope).connect(output);
    oscillator.start(start + delay);
    oscillator.stop(start + delay + duration + 0.01);
  }

  function noise(delay: number, duration: number, level: number, cutoff: number) {
    const buffer = audio!.createBuffer(1, Math.ceil(audio!.sampleRate * duration), audio!.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length);
    const source = audio!.createBufferSource();
    const filter = audio!.createBiquadFilter();
    const envelope = audio!.createGain();
    source.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.value = cutoff;
    filter.Q.value = 0.7;
    envelope.gain.value = level;
    source.connect(filter).connect(envelope).connect(output);
    source.start(start + delay);
    source.stop(start + delay + duration);
  }

  if (kind === "hover") { note(680, 0, .075, "sine", .16); return; }
  if (kind === "open") {
    noise(0, .32, .75, 1500);
    note(95, 0, .38, "triangle", .7, 50);
    [0, .09, .18].forEach((delay, index) => note(360 + index * 170, delay, .13, "square", .12));
    return;
  }
  // A short card slide followed by a slot-machine style chime. Higher rarities add harmonic layers.
  noise(0, .12, .26, 2400);
  if (kind === "success") { note(520, .055, .17, "triangle", .31); note(780, .15, .28, "sine", .25); return; }
  const melody = kind === "rare" ? [392, 587, 784] : kind === "legendary" ? [330, 494, 659, 988] : [261, 392, 523, 784, 1046];
  melody.forEach((frequency, index) => {
    const delay = .08 + index * (kind === "mythic" ? .105 : .09);
    note(frequency, delay, kind === "mythic" ? .7 : .46, "sine", .42);
    if (kind !== "rare") note(frequency / 2, delay, .32, "triangle", .17);
  });
  if (kind === "legendary" || kind === "mythic") {
    note(kind === "mythic" ? 130 : 165, .01, .75, "triangle", .55, kind === "mythic" ? 98 : 110);
    noise(.18, .55, .14, 4000);
  }
}


export function playRevealTone(rarity: Rarity) {
  if (rarity === "MYTHIC") {
    playTone("mythic");
    return;
  }
  if (rarity === "LEGENDARY") {
    playTone("legendary");
    return;
  }
  if (rarity === "RARE" || rarity === "ULTRA_RARE") {
    playTone("rare");
    return;
  }
  playTone("success");
}
