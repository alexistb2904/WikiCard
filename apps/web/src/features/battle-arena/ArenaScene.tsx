import { useTexture } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { CanvasTexture, EquirectangularReflectionMapping, RepeatWrapping, SRGBColorSpace } from "three";
import { arenaAssets } from "./assetManifest";
import { PhysicalWikiCard } from "./PhysicalWikiCard";
import type { ArenaQuality } from "./arenaQuality";
import type { ArenaState, Placement, Zone } from "./types";

const zoneX: Record<Zone, number> = { LEFT: -2.85, CENTER: 0, RIGHT: 2.85 };

function ArenaMaterials({ quality }: { quality: ArenaQuality }) {
	const wood = useTexture(arenaAssets.wood);
	const environment = useTexture(arenaAssets.environment);
	const { scene, invalidate } = useThree();
	useEffect(() => {
		wood.colorSpace = SRGBColorSpace;
		wood.wrapS = wood.wrapT = RepeatWrapping;
		environment.mapping = EquirectangularReflectionMapping;
		environment.colorSpace = SRGBColorSpace;
		scene.environment = quality === "FULL" ? environment : null;
		invalidate();
		return () => { scene.environment = null; };
	}, [wood, environment, quality, scene, invalidate]);
	return <>
		<mesh receiveShadow position={[0, -0.24, 0]}>
			<boxGeometry args={[9.6, 0.42, 6.1]} />
			<meshStandardMaterial map={wood} color="#49332a" roughness={0.48} />
		</mesh>
		<mesh receiveShadow position={[0, -0.015, 0]}>
			<boxGeometry args={[8.85, 0.06, 5.36]} />
			<meshStandardMaterial color="#11362b" roughness={0.96} />
		</mesh>
		{[-4.46, 4.46].map((x) => <mesh key={x} position={[x, 0.02, 0]}><boxGeometry args={[0.028, 0.016, 5.38]} /><meshStandardMaterial color="#ad9164" metalness={0.65} roughness={0.4} /></mesh>)}
		{[-2.7, 2.7].map((z) => <mesh key={z} position={[0, 0.02, z]}><boxGeometry args={[8.95, 0.016, 0.028]} /><meshStandardMaterial color="#ad9164" metalness={0.65} roughness={0.4} /></mesh>)}
	</>;
}

function FocusTokens({ count, opponent = false }: { count: number; opponent?: boolean }) {
	return <group position={[3.6, 0.1, opponent ? -2.18 : 2.18]}>
		{Array.from({ length: count }, (_, index) => <mesh key={index} castShadow position={[-index * 0.27, index * 0.018, 0]}>
			<cylinderGeometry args={[0.12, 0.12, 0.035, 20]} />
			<meshStandardMaterial color={opponent ? "#597262" : "#b79a63"} metalness={0.65} roughness={0.42} />
		</mesh>)}
	</group>;
}

function PhysicalDeck() {
	const back = useMemo(() => {
		const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 352;
		const ctx = canvas.getContext("2d")!;
		ctx.fillStyle = "#183a2c"; ctx.fillRect(0, 0, 256, 352);
		ctx.strokeStyle = "#bda579"; ctx.lineWidth = 7; ctx.strokeRect(14, 14, 228, 324);
		ctx.lineWidth = 2; ctx.strokeRect(27, 27, 202, 298);
		ctx.fillStyle = "#dac79a"; ctx.font = "bold 125px Georgia"; ctx.textAlign = "center"; ctx.fillText("W", 128, 206);
		ctx.font = "bold 20px sans-serif"; ctx.fillText("WIKICARD", 128, 255);
		const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; return texture;
	}, []);
	useEffect(() => () => back.dispose(), [back]);
	return <group position={[-3.55, 0.055, 2.07]}>
		{[0, 1, 2].map((index) => <mesh key={index} position={[0, index * 0.035, 0]} castShadow><boxGeometry args={[0.65, 0.028, 0.9]} /><meshStandardMaterial color={index === 2 ? "#385c4c" : "#a58b61"} roughness={0.7} /></mesh>)}
		<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.089, 0]}><planeGeometry args={[0.61, 0.86]} /><meshBasicMaterial map={back} /></mesh>
	</group>;
}

function InfluenceTokens({ score, opponent = false }: { score: number; opponent?: boolean }) {
	return <group position={[-3.75, 0.08, opponent ? -2.16 : 2.16]}>
		{Array.from({ length: Math.min(score, 15) }, (_, index) => <mesh key={index} castShadow position={[(index % 5) * 0.18, Math.floor(index / 5) * 0.045, 0]}>
			<cylinderGeometry args={[0.08, 0.08, 0.032, 16]} />
			<meshStandardMaterial color={opponent ? "#4e7562" : "#bea16b"} metalness={0.5} roughness={0.5} />
		</mesh>)}
	</group>;
}

export function ArenaScene({ arena, ownId, quality, animateIds, selectedZone, onSelectZone, onOpenCard }: {
	arena: ArenaState; ownId: string; quality: ArenaQuality; animateIds: string[]; selectedZone: Zone | null;
	onSelectZone(zone: Zone): void; onOpenCard(cardId: string): void;
}) {
	const { camera, invalidate } = useThree();
	useEffect(() => {
		const update = () => {
			const mobile = window.innerWidth < 650;
			camera.position.set(0, mobile ? 9.5 : 6.45, mobile ? 2.55 : 7.45);
			camera.lookAt(0, 0, mobile ? -0.05 : 0.08);
			camera.updateProjectionMatrix();
			invalidate();
		};
		update();
		window.addEventListener("resize", update);
		return () => window.removeEventListener("resize", update);
	}, [camera, invalidate]);
	const grouped = useMemo(() => {
		const counts = new Map<string, number>();
		return arena.board.map((placement) => {
			const key = `${placement.zone}:${placement.playerId}`;
			const index = counts.get(key) ?? 0;
			counts.set(key, index + 1);
			return { placement, index };
		});
	}, [arena.board]);
	return <>
		<color attach="background" args={["#06100e"]} />
		<ambientLight intensity={quality === "FULL" ? 0.48 : 0.68} />
		<directionalLight position={[-3, 8, 5]} intensity={quality === "FULL" ? 2 : 1.5} color="#ffdfaa" castShadow={quality === "FULL"} shadow-mapSize={[1024, 1024]} />
		{quality === "FULL" && <pointLight position={[5, 5, -3]} color="#749887" intensity={5} distance={14} />}
		<ArenaMaterials quality={quality} />
		{(["LEFT", "CENTER", "RIGHT"] as Zone[]).map((zone) => <group key={zone} position={[zoneX[zone], 0.022, 0]}>
			<mesh receiveShadow onClick={() => onSelectZone(zone)}>
				<boxGeometry args={[2.68, 0.013, 4.12]} />
				<meshStandardMaterial color={selectedZone === zone ? "#275847" : "#1a4134"} transparent opacity={selectedZone === zone ? 0.64 : 0.25} roughness={0.98} />
			</mesh>
			<mesh position={[0, 0.016, -2.06]}><boxGeometry args={[2.68, 0.015, 0.018]} /><meshStandardMaterial color="#a78b5e" /></mesh>
			<mesh position={[0, 0.016, 2.06]}><boxGeometry args={[2.68, 0.015, 0.018]} /><meshStandardMaterial color="#a78b5e" /></mesh>
		</group>)}
		{grouped.map(({ placement, index }) => {
			const owned = placement.playerId === ownId;
			const position: [number, number, number] = [zoneX[placement.zone] + ((index % 3) - 1) * 0.76, 0.1 + Math.floor(index / 3) * 0.045, (owned ? 0.94 : -0.97) + Math.floor(index / 3) * (owned ? 0.24 : -0.24)];
			return <PhysicalWikiCard key={`${placement.playerId}:${placement.card.id}`} placement={placement} definition={arena.visibleCards.find((entry) => entry.id === placement.card.id)?.definition} position={position} animate={animateIds.includes(`${placement.playerId}:${placement.card.id}`)} reduced={quality === "REDUCED"} onClick={() => onOpenCard(placement.card.id)} />;
		})}
		<FocusTokens count={arena.focus} />
		<FocusTokens count={arena.opponentFocus} opponent />
		<InfluenceTokens score={arena.scores[ownId] ?? 0} />
		<InfluenceTokens score={Object.entries(arena.scores).find(([id]) => id !== ownId)?.[1] ?? 0} opponent />
		<PhysicalDeck />
	</>;
}
