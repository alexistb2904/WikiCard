import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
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

export type CardEffectContext = "detail" | "opening" | "summary" | "catalog" | "none";

interface WikiCardProps {
	card: CardDefinition;
	compact?: boolean;
	onClick?: () => void;
	effect?: CardEffectContext;
}

const effectIntensity: Record<CardEffectContext, number> = {
	detail: 1,
	opening: 1.08,
	summary: 0.78,
	catalog: 0.52,
	none: 0,
};

function canUsePointerParallax(pointerType: string, effect: CardEffectContext) {
	if (effect === "none" || pointerType !== "mouse" || typeof window === "undefined") return false;
	return window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 761px)").matches;
}

export function WikiCard({ card, compact = false, onClick, effect = compact ? "catalog" : "detail" }: WikiCardProps) {
	const ref = useRef<HTMLButtonElement>(null);
	const rectRef = useRef<DOMRect | null>(null);
	const frameRef = useRef<number | null>(null);
	const pendingPointer = useRef<{ x: number; y: number } | null>(null);
	const parallaxEnabled = useRef(false);
	const reduceMotion = useReducedMotion();
	const image = card.imageOverrideUrl ?? card.article.imageUrl;
	const intensity = effectIntensity[effect];

	function commitPointerFrame() {
		frameRef.current = null;
		const node = ref.current;
		const point = pendingPointer.current;
		const box = rectRef.current;
		if (!node || !point || !box || !parallaxEnabled.current) return;

		const x = Math.min(1, Math.max(0, (point.x - box.left) / box.width));
		const y = Math.min(1, Math.max(0, (point.y - box.top) / box.height));
		const rotateX = (0.5 - y) * 9 * intensity;
		const rotateY = (x - 0.5) * 11 * intensity;

		node.style.setProperty("--mx", `${(x * 100).toFixed(2)}%`);
		node.style.setProperty("--my", `${(y * 100).toFixed(2)}%`);
		node.style.setProperty("--nx", (x - 0.5).toFixed(3));
		node.style.setProperty("--ny", (y - 0.5).toFixed(3));
		node.style.setProperty("--rx", `${rotateX.toFixed(2)}deg`);
		node.style.setProperty("--ry", `${rotateY.toFixed(2)}deg`);
		node.style.setProperty("--art-x", `${((0.5 - x) * 7 * intensity).toFixed(2)}px`);
		node.style.setProperty("--art-y", `${((0.5 - y) * 7 * intensity).toFixed(2)}px`);
	}

	function queuePointer(event: ReactPointerEvent<HTMLButtonElement>) {
		if (!parallaxEnabled.current) return;
		pendingPointer.current = { x: event.clientX, y: event.clientY };
		if (frameRef.current === null) frameRef.current = window.requestAnimationFrame(commitPointerFrame);
	}

	function startParallax(event: ReactPointerEvent<HTMLButtonElement>) {
		const node = ref.current;
		parallaxEnabled.current = !reduceMotion && canUsePointerParallax(event.pointerType, effect);
		if (!node || !parallaxEnabled.current) return;
		rectRef.current = node.getBoundingClientRect();
		node.dataset.tilt = "active";
		queuePointer(event);
	}

	function resetParallax() {
		const node = ref.current;
		parallaxEnabled.current = false;
		rectRef.current = null;
		pendingPointer.current = null;
		if (frameRef.current !== null) {
			window.cancelAnimationFrame(frameRef.current);
			frameRef.current = null;
		}
		if (!node) return;
		delete node.dataset.tilt;
		node.style.setProperty("--rx", "0deg");
		node.style.setProperty("--ry", "0deg");
		node.style.setProperty("--nx", "0");
		node.style.setProperty("--ny", "0");
		node.style.setProperty("--art-x", "0px");
		node.style.setProperty("--art-y", "0px");
	}

	useEffect(
		() => () => {
			if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
		},
		[],
	);

	return (
		<motion.button
			ref={ref}
			type="button"
			className={`wiki-card ${compact ? "compact" : ""}`}
			data-rarity={card.rarity}
			data-card-effect={effect}
			data-motion={reduceMotion ? "reduced" : "full"}
			onPointerEnter={startParallax}
			onPointerMove={queuePointer}
			onPointerLeave={resetParallax}
			onPointerCancel={resetParallax}
			{...(onClick ? { onClick } : {})}
			{...(reduceMotion || effect === "none" ? {} : { whileTap: { scale: 0.985 } })}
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
