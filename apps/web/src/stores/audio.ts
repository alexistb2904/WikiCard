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

let context: AudioContext | undefined;
function ctx() { return context ??= new AudioContext(); }

export function playTone(kind: "hover" | "open" | "rare" | "legendary" | "mythic" | "success") {
  const { master, sfx, muted } = useAudioStore.getState();
  if (muted || master <= 0 || sfx <= 0) return;
  const audio = ctx();
  const gain = audio.createGain();
  gain.gain.value = master * sfx * 0.12;
  gain.connect(audio.destination);
  const frequencies: Record<typeof kind, number[]> = {
    hover: [520], open: [150, 260], rare: [440, 660], legendary: [330, 660, 990], mythic: [220, 440, 880, 1320], success: [480, 720],
  };
  frequencies[kind].forEach((frequency, index) => {
    const osc = audio.createOscillator();
    const voice = audio.createGain();
    osc.type = kind === "mythic" ? "sine" : "triangle";
    osc.frequency.value = frequency;
    voice.gain.setValueAtTime(0.0001, audio.currentTime + index * 0.055);
    voice.gain.exponentialRampToValueAtTime(0.7, audio.currentTime + index * 0.055 + 0.015);
    voice.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + index * 0.055 + 0.24);
    osc.connect(voice).connect(gain);
    osc.start(audio.currentTime + index * 0.055);
    osc.stop(audio.currentTime + index * 0.055 + 0.27);
  });
}
