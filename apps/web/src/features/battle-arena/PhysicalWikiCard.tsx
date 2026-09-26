import { RoundedBox } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
	CanvasTexture,
	DoubleSide,
	LinearFilter,
	SRGBColorSpace,
	Texture,
	TextureLoader,
	Vector3,
	type Group,
} from "three";
import { API_URL } from "../../lib/api";
import type { CardDefinition, Rarity } from "../../lib/types";
import type { Placement } from "./types";

const shellColor: Record<Rarity, string> = {
	BASIC: "#989b95",
	COMMON: "#6faa83",
	ULTRA_COMMON: "#55b9ae",
	RARE: "#6d98c9",
	ULTRA_RARE: "#b499d2",
	LEGENDARY: "#b58b3d",
	MYTHIC: "#b65d80",
};

const rarityLabel: Record<Rarity, string> = {
	BASIC: "BASIQUE",
	COMMON: "COMMUN",
	ULTRA_COMMON: "ULTRA COMMUN",
	RARE: "RARE",
	ULTRA_RARE: "ULTRA RARE",
	LEGENDARY: "LÉGENDAIRE",
	MYTHIC: "MYTHIQUE",
};

const facePalette: Record<Rarity, { start: string; end: string; accent: string; ink: string }> = {
	BASIC: { start: "#3a3d3e", end: "#222627", accent: "#b7bdb9", ink: "#f1eadb" },
	COMMON: { start: "#2d5141", end: "#1a3027", accent: "#77c995", ink: "#eef5ee" },
	ULTRA_COMMON: { start: "#2b5055", end: "#1a3236", accent: "#5dd3c1", ink: "#eaf7f5" },
	RARE: { start: "#304a67", end: "#1d2c3d", accent: "#78b5f5", ink: "#eef4fb" },
	ULTRA_RARE: { start: "#7f6a94", end: "#5a486d", accent: "#dfcbfa", ink: "#fff8ff" },
	LEGENDARY: { start: "#66502a", end: "#332919", accent: "#f4c153", ink: "#fff3cc" },
	MYTHIC: { start: "#653745", end: "#293e43", accent: "#eb73a6", ink: "#fff0f6" },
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

function fitText(ctx: CanvasRenderingContext2D, value: string, maxWidth: number, suffix = "…") {
	if (ctx.measureText(value).width <= maxWidth) return value;
	let clipped = value;
	while (clipped.length > 4 && ctx.measureText(clipped + suffix).width > maxWidth) clipped = clipped.slice(0, -1);
	return clipped + suffix;
}

function makeFaceTexture(placement: Placement, definition: CardDefinition | undefined) {
	const rarity = definition?.rarity ?? "BASIC";
	const palette = facePalette[rarity];
	const canvas = document.createElement("canvas");
	canvas.width = 440;
	canvas.height = 615;
	const ctx = canvas.getContext("2d")!;

	const frame = ctx.createLinearGradient(0, 0, 440, 615);
	frame.addColorStop(0, palette.start);
	frame.addColorStop(1, palette.end);
	ctx.fillStyle = frame;
	roundedRect(ctx, 4, 4, 432, 607, 28);
	ctx.fill();

	ctx.strokeStyle = palette.accent;
	ctx.lineWidth = 5;
	roundedRect(ctx, 8, 8, 424, 599, 25);
	ctx.stroke();
	ctx.strokeStyle = "rgba(255,255,255,.18)";
	ctx.lineWidth = 1.5;
	roundedRect(ctx, 17, 17, 406, 581, 20);
	ctx.stroke();

	ctx.fillStyle = "rgba(4,13,10,.54)";
	roundedRect(ctx, 24, 27, 172, 42, 18);
	ctx.fill();
	ctx.strokeStyle = "rgba(255,255,255,.15)";
	ctx.stroke();
	ctx.fillStyle = palette.ink;
	ctx.font = "900 17px Arial, sans-serif";
	ctx.textBaseline = "middle";
	ctx.fillText(rarityLabel[rarity], 40, 48);

	ctx.fillStyle = palette.accent;
	roundedRect(ctx, 298, 27, 118, 42, 18);
	ctx.fill();
	ctx.fillStyle = "#142019";
	ctx.font = "900 16px monospace";
	ctx.textAlign = "center";
	ctx.fillText("PWR " + placement.card.power, 357, 48);
	ctx.textAlign = "left";

	ctx.fillStyle = "#0d1c17";
	roundedRect(ctx, 24, 82, 392, 302, 18);
	ctx.fill();
	const artShade = ctx.createRadialGradient(220, 224, 15, 220, 224, 210);
	artShade.addColorStop(0, "rgba(50,89,72,.55)");
	artShade.addColorStop(1, "rgba(5,14,11,.92)");
	ctx.fillStyle = artShade;
	roundedRect(ctx, 24, 82, 392, 302, 18);
	ctx.fill();
	ctx.fillStyle = palette.accent;
	ctx.globalAlpha = .18;
	ctx.font = "italic 900 118px Georgia, serif";
	ctx.textAlign = "center";
	ctx.fillText("W", 220, 241);
	ctx.globalAlpha = 1;
	ctx.textAlign = "left";

	const title = definition?.article.title ?? "WikiCard";
	ctx.fillStyle = palette.ink;
	ctx.font = "900 28px Arial, sans-serif";
	ctx.fillText(fitText(ctx, title, 390), 26, 425);

	const description = definition?.article.description || "Article Wikipédia";
	ctx.fillStyle = "rgba(244,237,220,.72)";
	ctx.font = "500 14px Arial, sans-serif";
	ctx.fillText(fitText(ctx, description, 390), 26, 451);

	const stats = [
		{ x: 26, label: "ATK", value: placement.card.attack },
		{ x: 224, label: "DEF", value: placement.card.defense },
	];
	for (const stat of stats) {
		ctx.fillStyle = "rgba(5,14,11,.5)";
		roundedRect(ctx, stat.x, 478, 190, 78, 14);
		ctx.fill();
		ctx.strokeStyle = "rgba(255,255,255,.13)";
		ctx.lineWidth = 1;
		ctx.stroke();
		ctx.fillStyle = palette.ink;
		ctx.font = "900 29px monospace";
		ctx.fillText(String(stat.value), stat.x + 15, 510);
		ctx.fillStyle = palette.accent;
		ctx.font = "900 13px monospace";
		ctx.fillText(stat.label, stat.x + 15, 538);
	}

	ctx.fillStyle = "rgba(242,232,211,.56)";
	ctx.font = "800 11px monospace";
	ctx.fillText("WIKICARD · WIKIPÉDIA", 27, 583);

	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	texture.minFilter = LinearFilter;
	texture.needsUpdate = true;
	return texture;
}

function configureCover(texture: Texture, width: number, height: number) {
	const targetAspect = .80 / .62;
	const imageAspect = width / Math.max(1, height);
	texture.repeat.set(1, 1);
	texture.offset.set(0, 0);
	if (imageAspect > targetAspect) {
		const visibleX = targetAspect / imageAspect;
		texture.repeat.x = visibleX;
		texture.offset.x = (1 - visibleX) / 2;
	} else {
		const visibleY = imageAspect / targetAspect;
		texture.repeat.y = visibleY;
		texture.offset.y = (1 - visibleY) / 2;
	}
	texture.colorSpace = SRGBColorSpace;
	texture.minFilter = LinearFilter;
	texture.needsUpdate = true;
}

function wikipediaProxyUrl(value: string): string | null {
	try {
		const parsed = new URL(value);
		if (parsed.protocol !== "https:" || parsed.hostname !== "upload.wikimedia.org") return null;
		return `${API_URL.replace(/\/$/, "")}/public/wikipedia-image?url=${encodeURIComponent(parsed.toString())}`;
	} catch {
		return null;
	}
}

function artworkSources(definition: CardDefinition | undefined): string[] {
	if (!definition) return [];
	const override = definition.imageOverrideUrl ?? null;
	const articleImage = definition.article.imageUrl ?? null;
	const values = [
		override,
		articleImage ? wikipediaProxyUrl(articleImage) : null,
		articleImage,
	].filter((value): value is string => Boolean(value));
	return [...new Set(values)];
}

function useArticleTexture(sources: string[]) {
	const [texture, setTexture] = useState<Texture | null>(null);
	const { invalidate } = useThree();

	useEffect(() => {
		setTexture(null);
		if (!sources.length) {
			invalidate();
			return;
		}
		let active = true;
		let loaded: Texture | null = null;
		let bitmap: ImageBitmap | null = null;
		let sourceIndex = 0;
		const loader = new TextureLoader();
		loader.setCrossOrigin("anonymous");
		const proxyPrefix = `${API_URL.replace(/\/$/, "")}/public/wikipedia-image?`;

		const failAndContinue = () => {
			if (!active) return;
			sourceIndex += 1;
			void loadNext();
		};

		const loadNext = async () => {
			const source = sources[sourceIndex];
			if (!source) {
				if (active) {
					setTexture(null);
					invalidate();
				}
				return;
			}

			if (source.startsWith(proxyPrefix)) {
				try {
					const response = await fetch(source, { credentials: "omit", mode: "cors", cache: "force-cache" });
					if (!response.ok) throw new Error(`Wikipedia artwork HTTP ${response.status}`);
					const blob = await response.blob();
					const nextBitmap = await createImageBitmap(blob);
					if (!active) {
						nextBitmap.close();
						return;
					}
					bitmap = nextBitmap;
					const next = new Texture(nextBitmap);
					configureCover(next, nextBitmap.width, nextBitmap.height);
					loaded = next;
					setTexture(next);
					invalidate();
				} catch {
					failAndContinue();
				}
				return;
			}

			loader.load(
				source,
				(next) => {
					if (!active) {
						next.dispose();
						return;
					}
					loaded = next;
					const image = next.image as HTMLImageElement;
					configureCover(next, image.naturalWidth, image.naturalHeight);
					setTexture(next);
					invalidate();
				},
				undefined,
				failAndContinue,
			);
		};

		void loadNext();
		return () => {
			active = false;
			loaded?.dispose();
			bitmap?.close();
		};
	}, [sources, invalidate]);

	return texture;
}

export function PhysicalWikiCard({ placement, definition, position, animate, reduced, onClick }: {
	placement: Placement;
	definition?: CardDefinition | undefined;
	position: [number, number, number];
	animate: boolean;
	reduced: boolean;
	onClick(): void;
}) {
	const group = useRef<Group>(null);
	const { invalidate } = useThree();
	const target = useMemo(() => new Vector3(...position), [position[0], position[1], position[2]]);
	const rarity = definition?.rarity ?? "BASIC";
	const artworkCandidates = useMemo(
		() => artworkSources(definition),
		[definition?.imageOverrideUrl, definition?.article.imageOverrideUrl, definition?.article.imageUrl],
	);
	const artwork = useArticleTexture(artworkCandidates);
	const face = useMemo(
		() => makeFaceTexture(placement, definition),
		[
			placement.card.attack,
			placement.card.defense,
			placement.card.power,
			definition?.id,
			definition?.rarity,
			definition?.article.title,
			definition?.article.description,
		],
	);

	useEffect(() => () => face.dispose(), [face]);

	useLayoutEffect(() => {
		if (!group.current) return;
		if (animate && !reduced) {
			group.current.position.set(target.x, 1.35, target.z + 1.05);
			group.current.rotation.x = Math.PI * .92;
		} else {
			group.current.position.copy(target);
			group.current.rotation.x = 0;
		}
		invalidate();
	}, [animate, reduced, target, invalidate]);

	useFrame(() => {
		if (!group.current || reduced) return;
		const positionSettled = group.current.position.distanceToSquared(target) < .00015;
		const rotationSettled = Math.abs(group.current.rotation.x) < .008;
		if (positionSettled && rotationSettled) return;
		group.current.position.lerp(target, .17);
		group.current.rotation.x *= .8;
		invalidate();
	});

	return <group
		ref={group}
		onClick={(event) => {
			event.stopPropagation();
			onClick();
		}}>
		<RoundedBox args={[.92, .008, 1.28]} radius={.003} smoothness={2} castShadow receiveShadow>
			<meshPhysicalMaterial
				color={shellColor[rarity]}
				roughness={rarity === "BASIC" ? .8 : .48}
				metalness={rarity === "LEGENDARY" || rarity === "MYTHIC" ? .28 : .08}
				clearcoat={rarity === "ULTRA_RARE" || rarity === "LEGENDARY" || rarity === "MYTHIC" ? .42 : .12}
				clearcoatRoughness={.38}
			/>
		</RoundedBox>

		<mesh position={[0, .005, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={30} frustumCulled={false}>
			<planeGeometry args={[.88, 1.24]} />
			<meshBasicMaterial map={face} toneMapped={false} side={DoubleSide} depthTest={false} depthWrite={false} />
		</mesh>

		{artwork && <mesh position={[0, .0058, -.145]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={31} frustumCulled={false}>
			<planeGeometry args={[.80, .62]} />
			<meshBasicMaterial map={artwork} toneMapped={false} side={DoubleSide} depthTest={false} depthWrite={false} />
		</mesh>}

		<mesh position={[0, -.0045, 0]} rotation={[Math.PI / 2, 0, 0]}>
			<planeGeometry args={[.86, 1.21]} />
			<meshStandardMaterial color="#173d30" roughness={.64} metalness={.08} />
		</mesh>
	</group>;
}
