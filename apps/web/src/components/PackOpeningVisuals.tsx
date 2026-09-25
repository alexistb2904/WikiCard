import type { CSSProperties, ReactNode } from "react";
import { packArtworkFor } from "../lib/pack-assets";

type StackStyle = CSSProperties & Record<`--${string}`, string | number>;

export function PackOpeningBooster({
	packKey,
	opening,
	cardCount,
	quickMode,
}: {
	packKey: string;
	opening: boolean;
	cardCount: number;
	quickMode: boolean;
}) {
	const artwork = packArtworkFor(packKey);
	const visibleCards = Math.min(Math.max(cardCount, 1), 5);

	return (
		<span className={`pack-opening-booster ${opening ? "is-opening" : ""} ${quickMode ? "is-quick" : ""}`} aria-hidden="true">
			<span className="pack-opening-halo" />
			<span className="pack-emerging-stack">
				{Array.from({ length: visibleCards }, (_, index) => {
					const style: StackStyle = {
						"--stack-rot-start": `${index - 2}deg`,
						"--stack-rot-end": `${(index - 2) * 2}deg`,
						"--stack-x": `${(index - 2) * 5}%`,
						"--stack-y": `${index * 1.5}%`,
						"--emerge-delay": `${1.12 + index * 0.045}s`,
						"--quick-delay": `${0.02 + index * 0.018}s`,
					};
					return (
						<span className="pack-emerging-card" key={index} style={style}>
							<span>W</span>
						</span>
					);
				})}
			</span>
			<img className="pack-cut-body" src={artwork.original} alt="" draggable={false} decoding="async" />
			{Array.from({ length: 4 }, (_, index) => (
				<img
					className={`pack-cut-piece pack-cut-piece-${index + 1}`}
					src={artwork.original}
					alt=""
					key={index}
					draggable={false}
					decoding="async"
				/>
			))}
			<span className="pack-cut-line" />
			<span className="pack-cut-flare" />
		</span>
	);
}

export function OpeningCardStack({ remaining, children }: { remaining: number; children: ReactNode }) {
	const backs = Math.min(Math.max(remaining, 0), 4);
	return (
		<div className="opening-hand-stack">
			{Array.from({ length: backs }, (_, index) => {
				const depth = backs - index;
				const style: StackStyle = {
					"--stack-x": `${depth * 7}px`,
					"--stack-y": `${depth * -5}px`,
					"--stack-rot": `${depth * 1.15}deg`,
					"--stack-scale": String(1 - depth * 0.012),
				};
				return (
					<span className="opening-hand-back" key={index} style={style} aria-hidden="true">
						<span>W</span>
					</span>
				);
			})}
			<div className="opening-hand-front">{children}</div>
		</div>
	);
}
