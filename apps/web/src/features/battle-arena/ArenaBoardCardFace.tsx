import type { CardDefinition, Rarity } from "../../lib/types";
import type { Placement } from "./types";
import "./arena-board-card.css";

const rarityLabels: Record<Rarity, string> = {
	BASIC: "Basique",
	COMMON: "Commun",
	ULTRA_COMMON: "Ultra commun",
	RARE: "Rare",
	ULTRA_RARE: "Ultra rare",
	LEGENDARY: "Légendaire",
	MYTHIC: "Mythique",
};

export function ArenaBoardCardFace({ placement, definition }: {
	placement: Placement;
	definition?: CardDefinition | undefined;
}) {
	const rarity = definition?.rarity ?? "BASIC";
	const image = definition?.imageOverrideUrl ?? definition?.article.imageOverrideUrl ?? definition?.article.imageUrl ?? null;
	const title = definition?.article.title ?? "WikiCard";

	return <article className="arena-board-card-face" data-rarity={rarity} aria-hidden="true">
		<div className="arena-board-card-topline">
			<span className="arena-board-card-rarity">{rarityLabels[rarity]}</span>
			<span className="arena-board-card-power">PWR {placement.card.power}</span>
		</div>
		<div className="arena-board-card-art">
			{image
				? <img src={image} alt="" draggable={false} loading="eager" decoding="async" />
				: <div className="arena-board-card-art-fallback"><span>W</span><small>WIKIPEDIA</small></div>}
			<span className="arena-board-card-vignette" />
		</div>
		<div className="arena-board-card-copy">
			<h3>{title}</h3>
			<div className="arena-board-card-stats">
				<span><b>{placement.card.attack}</b><small>ATK</small></span>
				<span><b>{placement.card.defense}</b><small>DEF</small></span>
			</div>
			<small className="arena-board-card-brand">WIKICARD · WIKIPÉDIA</small>
		</div>
	</article>;
}
