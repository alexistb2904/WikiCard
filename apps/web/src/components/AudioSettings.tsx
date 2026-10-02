import { RotateCcw, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { forwardRef } from "react";
import { SOUND_CUE_META, useAudioStore } from "../stores/audio";

function pct(value: number) {
	return Math.round(value * 100);
}

interface AudioSettingsPopoverProps {
	onClose: () => void;
}

export const AudioSettingsPopover = forwardRef<HTMLDivElement, AudioSettingsPopoverProps>(function AudioSettingsPopover({ onClose }, ref) {
	const audio = useAudioStore();

	return (
		<div ref={ref} className="atlas-audio-popover audio-settings-popover" role="dialog" aria-label="Réglages audio">
			<div className="audio-settings-head">
				<div>
					<span>
						<SlidersHorizontal size={14} /> EFFETS AUDIO
					</span>
					<strong>Son WikiCard</strong>
				</div>
				<div style={{ display: "flex", gap: 6 }}>
					<button type="button" className="audio-reset" onClick={audio.resetAudio} aria-label="Réinitialiser les réglages" title="Réinitialiser les réglages">
						<RotateCcw size={15} />
					</button>
					<button type="button" className="audio-reset" onClick={onClose} aria-label="Fermer les réglages audio" title="Fermer">
						<X size={16} />
					</button>
				</div>
			</div>

			<label className="audio-volume-row audio-master-row">
				<span>
					<b>Volume général</b>
					<small>{pct(audio.master)}%</small>
				</span>
				<input
					aria-label="Volume général"
					type="range"
					min="0"
					max="1"
					step="0.02"
					value={audio.master}
					onChange={(event) => audio.setMaster(Number(event.target.value))}
				/>
			</label>

			<div className="audio-bus-grid">
				<button
					type="button"
					className={audio.sfxEnabled ? "audio-bus-toggle active" : "audio-bus-toggle"}
					aria-pressed={audio.sfxEnabled}
					onClick={() => audio.setSfxEnabled(!audio.sfxEnabled)}>
					<Sparkles size={17} />
					<span>
						<b>Effets sonores</b>
						<small>{audio.sfxEnabled ? "Activés" : "Coupés"}</small>
					</span>
				</button>
			</div>

			<div className="audio-mix-sliders">
				<label className="audio-volume-row">
					<span>
						<b>Volume des effets</b>
						<small>{pct(audio.sfx)}%</small>
					</span>
					<input
						aria-label="Volume effets sonores"
						type="range"
						min="0"
						max="1"
						step="0.02"
						value={audio.sfx}
						onChange={(event) => audio.setSfx(Number(event.target.value))}
					/>
				</label>
			</div>

			<details className="audio-cue-details">
				<summary>
					<span>Personnaliser les effets</span>
					<small>
						{SOUND_CUE_META.filter(({ id }) => audio.sounds[id] !== false).length}/{SOUND_CUE_META.length} actifs
					</small>
				</summary>
				<div className="audio-cue-list">
					{SOUND_CUE_META.map((cue) => (
						<label className="audio-cue-toggle" key={cue.id}>
							<span>
								<b>{cue.label}</b>
								<small>{cue.description}</small>
							</span>
							<input type="checkbox" checked={audio.sounds[cue.id] !== false} onChange={(event) => audio.setSoundEnabled(cue.id, event.target.checked)} />
							<i aria-hidden="true" />
						</label>
					))}
				</div>
			</details>

			<button type="button" className={audio.muted ? "audio-master-toggle muted" : "audio-master-toggle"} onClick={audio.toggleMute}>
				{audio.muted ? "Réactiver les effets sonores" : "Couper tous les effets"}
			</button>
		</div>
	);
});
