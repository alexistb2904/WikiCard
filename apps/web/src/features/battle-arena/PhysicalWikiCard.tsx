import { RoundedBox } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CanvasTexture, Color, Group, LinearFilter, SRGBColorSpace, Vector3 } from "three";
import type { CardDefinition } from "../../lib/types";
import type { Placement } from "./types";

const ink: Record<string, string> = {
	BASIC: "#b9b9ac", COMMON: "#b6bead", ULTRA_COMMON: "#71aab4", RARE: "#9abac6",
	ULTRA_RARE: "#a6bfa8", LEGENDARY: "#c7a767", MYTHIC: "#d0b486",
};

function makeCardTexture(card: Placement["card"], definition?: CardDefinition) {
	const canvas = document.createElement("canvas");
	canvas.width = 384;
	canvas.height = 528;
	const ctx = canvas.getContext("2d")!;
	const border = ink[definition?.rarity ?? "BASIC"] ?? ink.BASIC!;
	const draw = (picture?: HTMLImageElement) => {
		ctx.fillStyle = "#101a16";
		ctx.fillRect(0, 0, 384, 528);
		ctx.strokeStyle = border;
		ctx.lineWidth = 9;
		ctx.strokeRect(10, 10, 364, 508);
		ctx.fillStyle = "#162720";
		ctx.fillRect(26, 55, 332, 279);
		ctx.fillStyle = border;
		ctx.font = "bold 17px sans-serif";
		ctx.fillText("W  WIKICARD", 28, 44);
		if (picture) {
			ctx.save();
			ctx.beginPath();
			ctx.rect(26, 55, 332, 279);
			ctx.clip();
			const ratio = Math.max(332 / picture.width, 279 / picture.height);
			ctx.drawImage(picture, (332 - picture.width * ratio) / 2 + 26, (279 - picture.height * ratio) / 2 + 55, picture.width * ratio, picture.height * ratio);
			ctx.restore();
		}
		ctx.fillStyle = "#e8e0c9";
		ctx.font = "bold 25px sans-serif";
		const title = definition?.article.title ?? "WikiCard";
		let clipped = title;
		while (ctx.measureText(clipped).width > 325 && clipped.length > 4) clipped = clipped.slice(0, -2);
		ctx.fillText(clipped === title ? title : `${clipped}…`, 29, 378);
		ctx.fillStyle = border;
		ctx.font = "bold 25px monospace";
		ctx.fillText(`PWR ${card.power}`, 29, 434);
		ctx.font = "20px monospace";
		ctx.fillText(`ATK ${card.attack}     DEF ${card.defense}`, 29, 473);
		texture.needsUpdate = true;
	};
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	texture.minFilter = LinearFilter;
	draw();
	const src = definition?.imageOverrideUrl ?? definition?.article.imageUrl;
	let image: HTMLImageElement | undefined;
	if (src) {
		image = new Image();
		image.crossOrigin = "anonymous";
		image.onload = () => draw(image);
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
	const art = useMemo(() => makeCardTexture(placement.card, definition), [placement.card.id, placement.card.attack, placement.card.defense, placement.card.power, definition?.id, definition?.article.title, definition?.article.imageUrl, definition?.imageOverrideUrl]);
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
		<RoundedBox args={[0.85, 0.07, 1.17]} radius={0.04} smoothness={3} castShadow receiveShadow>
			<meshPhysicalMaterial color={new Color(ink[rarity] ?? "#c2aa77")} roughness={rarity === "BASIC" ? 0.8 : 0.35} metalness={rarity === "MYTHIC" || rarity === "LEGENDARY" ? 0.48 : 0.12} clearcoat={rarity === "ULTRA_RARE" || rarity === "MYTHIC" ? 0.6 : 0.15} />
		</RoundedBox>
		<mesh position={[0, 0.037, 0]} rotation={[-Math.PI / 2, 0, 0]}>
			<planeGeometry args={[0.77, 1.09]} />
			<meshBasicMaterial map={art.texture} />
		</mesh>
		<mesh position={[0, -0.037, 0]} rotation={[Math.PI / 2, 0, 0]}>
			<planeGeometry args={[0.77, 1.09]} />
			<meshStandardMaterial color="#1b4a38" roughness={0.63} metalness={0.2} />
		</mesh>
	</group>;
}
