import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { BookOpen, Shield, Sparkles, Swords } from "lucide-react";
import type { CardDefinition, Rarity } from "../lib/types";

const rarityLabels: Record<Rarity, string> = {
	BASIC: "Basique",
	COMMON: "Commun",
	ULTRA_COMMON: "Ultra commun",
	RARE: "Rare",
	ULTRA_RARE: "Ultra rare",
	LEGENDARY: "Légendaire",
	MYTHIC: "Mythique",
};

export function WikiCard({ card, compact = false, onClick }: { card: CardDefinition; compact?: boolean; onClick?: () => void }) {
	const ref = useRef<HTMLButtonElement>(null);
	const reduceMotion = useReducedMotion();
	const image = card.imageOverrideUrl ?? card.article.imageUrl;
	function move(event: ReactPointerEvent<HTMLButtonElement>) {
		if (reduceMotion || !ref.current || event.pointerType !== "mouse" || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
		const box = ref.current.getBoundingClientRect();
		const x = (event.clientX - box.left) / box.width;
		const y = (event.clientY - box.top) / box.height;
		ref.current.style.setProperty("--mx", `${x * 100}%`);
		ref.current.style.setProperty("--my", `${y * 100}%`);
		ref.current.style.setProperty("--rx", `${(0.5 - y) * 9}deg`);
		ref.current.style.setProperty("--ry", `${(x - 0.5) * 11}deg`);
	}
	function reset() {
		if (!ref.current) return;
		ref.current.style.setProperty("--rx", "0deg");
		ref.current.style.setProperty("--ry", "0deg");
	}
	return (
		<motion.button
			ref={ref}
			type="button"
			className={`wiki-card ${compact ? "compact" : ""}`}
			data-rarity={card.rarity}
			onPointerMove={move}
			onPointerLeave={reset}
			{...(onClick ? { onClick } : {})}
			{...(reduceMotion ? {} : { whileTap: { scale: 0.985 } })}
			aria-label={`${card.article.title}, ${rarityLabels[card.rarity]}. ${card.article.description ?? ""}`.trim()}>
			<span className="card-holo" aria-hidden="true" />
			<span className="card-grain" aria-hidden="true" />
			<div className="card-frame">
				<div className="card-topline">
					<span className="rarity-pill">
						<Sparkles size={12} />
						{rarityLabels[card.rarity]}
					</span>
					<span className="power-chip">PWR {card.power}</span>
				</div>
				<div className="card-art">
					{image ? (
						<img src={image} alt={`Illustration de l’article Wikipédia « ${card.article.title} »`} loading="lazy" decoding="async" />
					) : (
						<div className="card-art-fallback">
							<BookOpen size={42} />
							<span>W</span>
						</div>
					)}
					<div className="card-art-vignette" />
				</div>
				<div className="card-copy">
					<h3>{card.article.title}</h3>
					<p>{card.article.description || "Article Wikipédia français"}</p>
					<div className="card-stats">
						<span>
							<Swords size={15} />
							<b>{card.attack}</b>
							<small>ATK</small>
						</span>
						<span>
							<Shield size={15} />
							<b>{card.defense}</b>
							<small>DEF</small>
						</span>
					</div>
				</div>
			</div>
		</motion.button>
	);
}
