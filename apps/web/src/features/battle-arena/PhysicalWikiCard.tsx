import { Html, RoundedBox } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CanvasTexture, Color, Group, LinearFilter, SRGBColorSpace, Vector3 } from "three";
import { WikiCard } from "../../components/WikiCard";
import type { CardDefinition } from "../../lib/types";
import type { Placement } from "./types";

const ink: Record<string, string> = {
	BASIC: "#b9b9ac", COMMON: "#b6bead", ULTRA_COMMON: "#71aab4", RARE: "#9abac6",
	ULTRA_RARE: "#a6bfa8", LEGENDARY: "#c7a767", MYTHIC: "#d0b486",
};

const rarityLabels: Record<string, string> = {
	BASIC: "BASIQUE",
	COMMON: "COMMUN",
	ULTRA_COMMON: "ULTRA COMMUN",
	RARE: "RARE",
	ULTRA_RARE: "ULTRA RARE",
	LEGENDARY: "LÉGENDAIRE",
	MYTHIC: "MYTHIQUE",
};

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
	const r = Math.min(radius, width / 2, height / 2);
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.arcTo(x + width, y, x + width, y + height, r);
	ctx.arcTo(x + width, y + height, x, y + height, r);
	ctx.arcTo(x, y + height, x, y, r);
	ctx.arcTo(x, y, x + width, y, r);
	ctx.closePath();
}

function makeCardTexture(card: Placement["card"], definition: CardDefinition | undefined, onAsyncUpdate: () => void) {
	const canvas = document.createElement("canvas");
	canvas.width = 384;
	canvas.height = 528;
	const ctx = canvas.getContext("2d")!;
	const accent = ink[definition?.rarity ?? "BASIC"] ?? ink.BASIC!;
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	texture.minFilter = LinearFilter;

	const draw = (picture?: HTMLImageElement, notify = false) => {
		ctx.clearRect(0, 0, canvas.width, canvas.height);

		const shell = ctx.createLinearGradient(0, 0, 384, 528);
		shell.addColorStop(0, "#101d18");
		shell.addColorStop(0.55, "#0b1713");
		shell.addColorStop(1, "#14251e");
		ctx.fillStyle = shell;
		roundedRect(ctx, 5, 5, 374, 518, 24);
		ctx.fill();

		ctx.strokeStyle = accent;
		ctx.lineWidth = 7;
		roundedRect(ctx, 10, 10, 364, 508, 20);
		ctx.stroke();
		ctx.strokeStyle = "rgba(232,224,201,.42)";
		ctx.lineWidth = 1.5;
		roundedRect(ctx, 20, 20, 344, 488, 15);
		ctx.stroke();

		// Same hierarchy as the DOM WikiCard: rarity pill + PWR chip.
		ctx.font = "700 13px sans-serif";
		ctx.textBaseline = "middle";
		ctx.fillStyle = "rgba(7,18,14,.88)";
		roundedRect(ctx, 28, 29, 138, 30, 15);
		ctx.fill();
		ctx.strokeStyle = accent;
		ctx.lineWidth = 1;
		ctx.stroke();
		ctx.fillStyle = "#eee5cf";
		ctx.fillText(rarityLabels[definition?.rarity ?? "BASIC"] ?? "WIKICARD", 42, 44);

		ctx.fillStyle = accent;
		roundedRect(ctx, 272, 29, 82, 30, 15);
		ctx.fill();
		ctx.fillStyle = "#101914";
		ctx.textAlign = "center";
		ctx.font = "800 13px monospace";
		ctx.fillText("PWR " + card.power, 313, 44);
		ctx.textAlign = "left";

		// Artwork window.
		ctx.fillStyle = "#14261f";
		roundedRect(ctx, 28, 72, 328, 260, 14);
		ctx.fill();
		ctx.save();
		roundedRect(ctx, 28, 72, 328, 260, 14);
		ctx.clip();
		if (picture) {
			const ratio = Math.max(328 / picture.width, 260 / picture.height);
			const width = picture.width * ratio;
			const height = picture.height * ratio;
			ctx.drawImage(picture, 28 + (328 - width) / 2, 72 + (260 - height) / 2, width, height);
		} else {
			const art = ctx.createRadialGradient(192, 190, 10, 192, 190, 175);
			art.addColorStop(0, "#284c3d");
			art.addColorStop(1, "#0b1713");
			ctx.fillStyle = art;
			ctx.fillRect(28, 72, 328, 260);
			ctx.fillStyle = accent;
			ctx.textAlign = "center";
			ctx.font = "700 96px Georgia";
			ctx.fillText("W", 192, 202);
			ctx.textAlign = "left";
		}
		const vignette = ctx.createLinearGradient(0, 72, 0, 332);
		vignette.addColorStop(0.58, "rgba(4,10,8,0)");
		vignette.addColorStop(1, "rgba(4,10,8,.78)");
		ctx.fillStyle = vignette;
		ctx.fillRect(28, 72, 328, 260);
		ctx.restore();

		ctx.fillStyle = "#f0e7d1";
		ctx.font = "800 23px sans-serif";
		const title = definition?.article.title ?? "WikiCard";
		let clipped = title;
		while (ctx.measureText(clipped).width > 325 && clipped.length > 5) clipped = clipped.slice(0, -2);
		ctx.fillText(clipped === title ? title : clipped + "…", 30, 367);

		const description = definition?.article.description || "Article Wikipédia français";
		ctx.fillStyle = "#bcb3a0";
		ctx.font = "13px sans-serif";
		let summary = description;
		while (ctx.measureText(summary).width > 320 && summary.length > 8) summary = summary.slice(0, -2);
		ctx.fillText(summary === description ? summary : summary + "…", 30, 392);

		// Stat blocks deliberately mirror the DOM card footer.
		const statY = 414;
		for (const stat of [
			{ x: 30, label: "ATK", value: card.attack },
			{ x: 198, label: "DEF", value: card.defense },
		]) {
			ctx.fillStyle = "rgba(6,16,12,.72)";
			roundedRect(ctx, stat.x, statY, 156, 64, 10);
			ctx.fill();
			ctx.strokeStyle = "rgba(231,220,193,.2)";
			ctx.lineWidth = 1;
			ctx.stroke();
			ctx.fillStyle = accent;
			ctx.font = "800 24px monospace";
			ctx.fillText(String(stat.value), stat.x + 14, statY + 25);
			ctx.fillStyle = "#d6cdb9";
			ctx.font = "700 11px sans-serif";
			ctx.fillText(stat.label, stat.x + 14, statY + 47);
		}

		ctx.fillStyle = "rgba(229,218,191,.55)";
		ctx.font = "700 10px sans-serif";
		ctx.fillText("WIKICARD · WIKIPÉDIA", 30, 500);

		texture.needsUpdate = true;
		if (notify) onAsyncUpdate();
	};

	draw();
	const src = definition?.imageOverrideUrl ?? definition?.article.imageOverrideUrl ?? definition?.article.imageUrl;
	let image: HTMLImageElement | undefined;
	if (src) {
		image = new Image();
		image.crossOrigin = "anonymous";
		image.onload = () => draw(image, true);
		image.onerror = () => onAsyncUpdate();
		image.src = src;
	}
	return { texture, image };
}

export function PhysicalWikiCard({ placement, definition, position, animate, reduced, onClick }: {
	placement: Placement; definition?: CardDefinition | undefined; position: [number, number, number]; animate: boolean; reduced: boolean; onClick(): void;
}) {
	const group = useRef<Group>(null);
	const { invalidate } = useThree();
	const target = useMemo(() => new Vector3(...position), [position[0], position[1], position[2]]);
	const art = useMemo(() => makeCardTexture(placement.card, definition, invalidate), [placement.card.id, placement.card.attack, placement.card.defense, placement.card.power, definition?.id, definition?.rarity, definition?.article.title, definition?.article.description, definition?.article.imageUrl, definition?.imageOverrideUrl, invalidate]);
	const rarity = definition?.rarity ?? "BASIC";
	useEffect(() => () => { if (art.image) art.image.onload = null; art.texture.dispose(); }, [art]);
	useEffect(() => {
		if (!group.current) return;
		if (animate && !reduced) { group.current.position.set(position[0], 1.45, position[2] + 1.3); group.current.rotation.x = Math.PI; }
		else { group.current.position.copy(target); group.current.rotation.x = 0; }
		invalidate();
	}, [animate, reduced, target, invalidate]);
	useFrame(() => {
		if (!group.current || reduced) return;
		if (group.current.position.distanceToSquared(target) < 0.0002 && Math.abs(group.current.rotation.x) < 0.01) return;
		group.current.position.lerp(target, 0.17);
		group.current.rotation.x *= 0.82;
		invalidate();
	});
	return <group ref={group} onClick={(event) => { event.stopPropagation(); onClick(); }}>
		<RoundedBox args={[0.96, 0.07, 1.34]} radius={0.045} smoothness={3} castShadow receiveShadow>
			<meshPhysicalMaterial color={new Color(ink[rarity] ?? "#c2aa77")} roughness={rarity === "BASIC" ? 0.82 : 0.38} metalness={rarity === "MYTHIC" || rarity === "LEGENDARY" ? 0.52 : 0.12} clearcoat={rarity === "ULTRA_RARE" || rarity === "MYTHIC" ? 0.72 : 0.18} clearcoatRoughness={0.32} />
		</RoundedBox>
		<mesh position={[0, 0.041, 0]} rotation={[-Math.PI / 2, 0, 0]}>
			<planeGeometry args={[0.88, 1.24]} />
			<meshPhysicalMaterial map={art.texture} roughness={0.5} metalness={0.02} clearcoat={rarity === "ULTRA_RARE" || rarity === "MYTHIC" ? 0.28 : 0.08} clearcoatRoughness={0.4} polygonOffset polygonOffsetFactor={-1} />
		</mesh>
		{definition && <Html
			transform
			position={[0, 0.046, 0]}
			rotation={[-Math.PI / 2, 0, 0]}
			scale={0.00226}
			zIndexRange={[12, 0]}
			style={{ pointerEvents: "none" }}>
			<div className="arena-physical-dom-card" aria-hidden="true">
				<WikiCard card={definition} compact effect="none" />
			</div>
		</Html>}
		<mesh position={[0, -0.041, 0]} rotation={[Math.PI / 2, 0, 0]}>
			<planeGeometry args={[0.88, 1.24]} />
			<meshStandardMaterial color="#173d30" roughness={0.56} metalness={0.18} />
		</mesh>
	</group>;
}
