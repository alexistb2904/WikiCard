import type { CSSProperties, ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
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

export function OpeningCardStack({
	cardKeys,
	currentIndex,
	quickMode,
	reduceMotion,
	onRevealComplete,
	children,
}: {
	cardKeys: string[];
	currentIndex: number;
	quickMode: boolean;
	reduceMotion: boolean | null;
	onRevealComplete(): void;
	children: ReactNode;
}) {
	const visibleCards = cardKeys.slice(currentIndex, currentIndex + 5);

	return (
		<div className="opening-hand-stack">
			<AnimatePresence initial>
				{visibleCards.map((cardKey, position) => {
					const current = position === 0;
					const depth = position;
					const target = current
						? { opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }
						: {
								opacity: 1,
								x: depth * 7,
								y: depth * -5,
								rotate: depth * 1.15,
								scale: 1 - depth * 0.012,
							};

					return (
						<motion.div
							className={`opening-stack-card ${current ? "is-current" : "is-back"}`}
							key={cardKey}
							style={{ zIndex: 20 - position }}
							initial={
								reduceMotion
									? false
									: current
										? { opacity: 0.98, x: quickMode ? 26 : 58, y: 10, rotate: quickMode ? 1.2 : 3.2, scale: 0.965 }
										: { opacity: 0, x: (depth + 1) * 7, y: (depth + 1) * -5, rotate: (depth + 1) * 1.15, scale: 1 - (depth + 1) * 0.012 }
							}
							animate={target}
							exit={
								reduceMotion
									? { opacity: 0 }
									: {
											opacity: 0,
											zIndex: 40,
											x: quickMode ? -82 : -175,
											y: quickMode ? 8 : 22,
											rotate: quickMode ? -5 : -12,
											scale: 0.96,
										}
							}
							transition={
								reduceMotion
									? { duration: 0 }
									: { duration: quickMode ? 0.1 : 0.28, ease: [0.16, 1, 0.3, 1] }
							}
							{...(current ? { onAnimationComplete: () => onRevealComplete() } : {})}>
							{current ? (
								<div className="opening-hand-front">{children}</div>
							) : (
								<div className="opening-hand-back-surface" aria-hidden="true">
									<span>W</span>
								</div>
							)}
						</motion.div>
					);
				})}
			</AnimatePresence>
		</div>
	);
}
