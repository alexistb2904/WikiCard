import { useEffect } from "react";
import { syncAudioEngine, unlockAudio } from "../stores/audio";

export function AudioDirector() {
  useEffect(() => {
    let armed = true;
    const unlock = () => {
      if (!armed) return;
      armed = false;
      void unlockAudio();
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
    };
    const visibility = () => syncAudioEngine();

    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    window.addEventListener("touchstart", unlock, { passive: true });
    document.addEventListener("visibilitychange", visibility);

    return () => {
      armed = false;
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  return null;
}
