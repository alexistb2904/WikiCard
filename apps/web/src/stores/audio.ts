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

type Sound = "hover" | "tap" | "nav" | "drawer" | "open" | "card" | "rare" | "legendary" | "mythic" | "success" | "complete";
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
  const compressor = audio.createDynamicsCompressor();
  output.gain.value = Math.min(.18, master * sfx * .14);
  compressor.threshold.value = -16;
  compressor.knee.value = 12;
  compressor.ratio.value = 4;
  output.connect(compressor).connect(audio.destination);
  const start = audio.currentTime + .006;

  function note(frequency: number, delay: number, duration: number, wave: OscillatorType = "sine", level = .28, sweep?: number) {
    const oscillator = audio!.createOscillator();
    const envelope = audio!.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, start + delay);
    if (sweep && sweep > 0) oscillator.frequency.exponentialRampToValueAtTime(sweep, start + delay + duration);
    envelope.gain.setValueAtTime(.0001, start + delay);
    envelope.gain.exponentialRampToValueAtTime(Math.max(.001, level), start + delay + .009);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + delay + duration);
    oscillator.connect(envelope).connect(output);
    oscillator.start(start + delay);
    oscillator.stop(start + delay + duration + .012);
  }

  function noise(delay: number, duration: number, level: number, cutoff: number, type: BiquadFilterType = "bandpass") {
    const buffer = audio!.createBuffer(1, Math.ceil(audio!.sampleRate * duration), audio!.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i += 1) {
      const progress = i / Math.max(1, samples.length - 1);
      samples[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * progress) * (1 - progress * .65);
    }
    const source = audio!.createBufferSource();
    const filter = audio!.createBiquadFilter();
    const envelope = audio!.createGain();
    source.buffer = buffer;
    filter.type = type;
    filter.frequency.value = cutoff;
    filter.Q.value = .72;
    envelope.gain.setValueAtTime(.0001, start + delay);
    envelope.gain.linearRampToValueAtTime(level, start + delay + .012);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + delay + duration);
    source.connect(filter).connect(envelope).connect(output);
    source.start(start + delay);
    source.stop(start + delay + duration + .01);
  }

  function sparkle(base: number, count: number, delay = 0) {
    for (let index = 0; index < count; index += 1) {
      const harmonic = [1, 1.25, 1.5, 2][index % 4]!;
      note(base * harmonic, delay + index * .052, .16 + index * .025, "sine", .18 - index * .012);
    }
  }

  if (kind === "hover") {
    note(760, 0, .055, "sine", .09, 860);
    return;
  }

  if (kind === "tap") {
    noise(0, .038, .09, 2900, "bandpass");
    note(250, 0, .055, "triangle", .10, 205);
    note(720, .018, .075, "sine", .07, 810);
    return;
  }

  if (kind === "nav") {
    note(390, 0, .08, "triangle", .11, 470);
    note(690, .045, .12, "sine", .10, 820);
    return;
  }

  if (kind === "drawer") {
    noise(0, .08, .08, 1800, "bandpass");
    note(180, 0, .14, "triangle", .12, 245);
    note(460, .04, .15, "sine", .08, 610);
    return;
  }

  if (kind === "open") {
    noise(0, .19, .42, 2350, "bandpass");
    noise(.035, .11, .16, 5200, "highpass");
    note(118, 0, .24, "triangle", .38, 74);
    note(430, .035, .12, "sine", .15, 540);
    note(650, .105, .16, "sine", .13, 760);
    return;
  }

  if (kind === "card" || kind === "success") {
    noise(0, .085, .16, 3400, "bandpass");
    note(610, .012, .12, "triangle", .17, 720);
    note(920, .07, .19, "sine", .19, 1080);
    return;
  }

  if (kind === "complete") {
    noise(0, .09, .10, 4300, "highpass");
    [440, 554.37, 659.25].forEach((frequency, index) => note(frequency, index * .055, .38, "sine", .21));
    note(880, .18, .44, "sine", .18, 1040);
    sparkle(1318.5, 3, .22);
    return;
  }

  noise(0, .10, .17, 3500, "bandpass");
  if (kind === "rare") {
    note(523.25, .015, .22, "triangle", .2);
    note(659.25, .085, .3, "sine", .23);
    note(783.99, .16, .38, "sine", .2);
    sparkle(1046.5, 2, .22);
    return;
  }

  if (kind === "legendary") {
    note(146.83, 0, .5, "triangle", .28, 110);
    [392, 587.33, 783.99, 1174.66].forEach((frequency, index) => note(frequency, .035 + index * .085, .44 + index * .04, "sine", .22));
    sparkle(1567.98, 4, .24);
    noise(.18, .34, .08, 5600, "highpass");
    return;
  }

  note(110, 0, .7, "triangle", .31, 73.42);
  [261.63, 392, 523.25, 783.99, 1046.5].forEach((frequency, index) => {
    note(frequency, .025 + index * .09, .58 + index * .045, "sine", .22);
    if (index > 1) note(frequency * 1.5, .06 + index * .09, .34, "sine", .09);
  });
  sparkle(1567.98, 5, .30);
  noise(.16, .52, .09, 6200, "highpass");
}

export function playRevealTone(rarity: Rarity) {
  if (rarity === "MYTHIC") return playTone("mythic");
  if (rarity === "LEGENDARY") return playTone("legendary");
  if (rarity === "RARE" || rarity === "ULTRA_RARE") return playTone("rare");
  playTone("card");
}
