import { useEffect } from "react";
import { unlockAudio } from "../stores/audio";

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

		window.addEventListener("pointerdown", unlock, { passive: true });
		window.addEventListener("keydown", unlock);
		window.addEventListener("touchstart", unlock, { passive: true });

		return () => {
			armed = false;
			window.removeEventListener("pointerdown", unlock);
			window.removeEventListener("keydown", unlock);
			window.removeEventListener("touchstart", unlock);
		};
	}, []);

	return null;
}
