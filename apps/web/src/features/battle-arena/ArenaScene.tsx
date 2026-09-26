import { Html, useTexture } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, type ReactNode } from "react";
import { CanvasTexture, EquirectangularReflectionMapping, RepeatWrapping, SRGBColorSpace } from "three";
import { arenaAssets } from "./assetManifest";
import { PhysicalWikiCard } from "./PhysicalWikiCard";
import type { ArenaQuality } from "./arenaQuality";
import type { ArenaState, Placement, Stat, Zone } from "./types";
import "./arena-board-hud.css";

const zoneX: Record<Zone, number> = { LEFT: -2.9, CENTER: 0, RIGHT: 2.9 };
const zoneLabels: Record<Zone, string> = { LEFT: "GAUCHE", CENTER: "CENTRE", RIGHT: "DROITE" };
const statLabels: Record<Stat, string> = { attack: "ATK", defense: "DEF", power: "PWR" };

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
		<mesh receiveShadow position={[0, -.24, 0]}>
			<boxGeometry args={[9.6, .42, 6.1]} />
			<meshStandardMaterial map={wood} color="#5a4034" roughness={.46} />
		</mesh>
		<mesh receiveShadow position={[0, -.015, 0]}>
			<boxGeometry args={[8.85, .06, 5.36]} />
			<meshStandardMaterial color="#194737" roughness={.92} />
		</mesh>
		{[-4.46, 4.46].map((x) => <mesh key={x} position={[x, .02, 0]}><boxGeometry args={[.028, .016, 5.38]} /><meshStandardMaterial color="#ad9164" metalness={.65} roughness={.4} /></mesh>)}
		{[-2.7, 2.7].map((z) => <mesh key={z} position={[0, .02, z]}><boxGeometry args={[8.95, .016, .028]} /><meshStandardMaterial color="#ad9164" metalness={.65} roughness={.4} /></mesh>)}
	</>;
}

function FocusTokens({ count, opponent = false }: { count: number; opponent?: boolean }) {
	return <group position={[3.55, .085, opponent ? -2.27 : 2.27]}>
		{Array.from({ length: count }, (_, index) => <mesh key={index} castShadow position={[-index * .27, 0, 0]}>
			<cylinderGeometry args={[.12, .12, .035, 20]} />
			<meshStandardMaterial color={opponent ? "#597262" : "#b79a63"} metalness={.65} roughness={.42} />
		</mesh>)}
	</group>;
}

function PhysicalDeck() {
	const back = useMemo(() => {
		const canvas = document.createElement("canvas");
		canvas.width = 256;
		canvas.height = 352;
		const ctx = canvas.getContext("2d")!;
		ctx.fillStyle = "#183a2c";
		ctx.fillRect(0, 0, 256, 352);
		ctx.strokeStyle = "#bda579";
		ctx.lineWidth = 7;
		ctx.strokeRect(14, 14, 228, 324);
		ctx.lineWidth = 2;
		ctx.strokeRect(27, 27, 202, 298);
		ctx.fillStyle = "#dac79a";
		ctx.font = "bold 125px Georgia";
		ctx.textAlign = "center";
		ctx.fillText("W", 128, 206);
		ctx.font = "bold 20px sans-serif";
		ctx.fillText("WIKICARD", 128, 255);
		const texture = new CanvasTexture(canvas);
		texture.colorSpace = SRGBColorSpace;
		return texture;
	}, []);
	useEffect(() => () => back.dispose(), [back]);
	return <group position={[-4.08, .05, 2.17]}>
		{[0, 1, 2].map((index) => <mesh key={index} position={[0, index * .019, 0]} castShadow>
			<boxGeometry args={[.52, .017, .76]} />
			<meshStandardMaterial color={index === 2 ? "#385c4c" : "#a58b61"} roughness={.72} />
		</mesh>)}
		<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, .061, 0]}>
			<planeGeometry args={[.49, .72]} />
			<meshBasicMaterial map={back} />
		</mesh>
	</group>;
}

function InfluenceTokens({ score, opponent = false }: { score: number; opponent?: boolean }) {
	return <group position={[opponent ? -4.07 : -3.33, .075, opponent ? -2.34 : 2.34]}>
		{Array.from({ length: Math.min(score, 15) }, (_, index) => {
			const column = index % 3;
			const row = Math.floor(index / 3);
			return <mesh key={index} castShadow position={[column * .18, row * .006, (opponent ? 1 : -1) * row * .16]}>
				<cylinderGeometry args={[.08, .08, .032, 16]} />
				<meshStandardMaterial color={opponent ? "#4e7562" : "#bea16b"} metalness={.5} roughness={.5} />
			</mesh>;
		})}
	</group>;
}

function BoardPlaque({ position, children, className = "" }: {
	position: [number, number, number];
	children: ReactNode;
	className?: string;
}) {
	return <Html
		transform
		center
		position={position}
		rotation={[-Math.PI / 2, 0, 0]}
		scale={.006}
		zIndexRange={[8, 0]}
		style={{ pointerEvents: "none", userSelect: "none" }}>
		<div className={"arena-board-plaque " + className}>{children}</div>
	</Html>;
}

function placementPosition(placement: Placement, ownId: string, index: number, count: number): [number, number, number] {
	const owned = placement.playerId === ownId;
	const rowSizes = count <= 3 ? [count] : count === 4 ? [2, 2] : [3, Math.max(1, count - 3)];
	const firstRowSize = rowSizes[0] ?? 1;
	const row = index < firstRowSize ? 0 : 1;
	const localIndex = row === 0 ? index : index - firstRowSize;
	const rowSize = rowSizes[row] ?? 1;
	const spacing = rowSize === 2 ? 1.04 : rowSize >= 3 ? .96 : 0;
	const offset = (localIndex - (rowSize - 1) / 2) * spacing;
	const z = count <= 3
		? (owned ? .98 : -.98)
		: owned ? (row === 0 ? .67 : 1.98) : (row === 0 ? -.67 : -1.98);
	return [zoneX[placement.zone] + offset, .09 + row * .004 + localIndex * .001, z];
}

export function ArenaScene({ arena, ownId, quality, animateIds, selectedZone, onSelectZone, onOpenCard }: {
	arena: ArenaState;
	ownId: string;
	quality: ArenaQuality;
	animateIds: string[];
	selectedZone: Zone | null;
	onSelectZone(zone: Zone): void;
	onOpenCard(cardId: string): void;
}) {
	const { camera, invalidate } = useThree();
	useEffect(() => {
		const update = () => {
			const mobile = window.innerWidth < 650;
			camera.position.set(0, mobile ? 9.5 : 6.45, mobile ? 2.55 : 7.45);
			camera.lookAt(0, 0, mobile ? -.05 : .08);
			camera.updateProjectionMatrix();
			invalidate();
		};
		update();
		window.addEventListener("resize", update);
		return () => window.removeEventListener("resize", update);
	}, [camera, invalidate]);

	const grouped = useMemo(() => {
		const totals = new Map<string, number>();
		for (const placement of arena.board) {
			const key = placement.zone + ":" + placement.playerId;
			totals.set(key, (totals.get(key) ?? 0) + 1);
		}
		const seen = new Map<string, number>();
		return arena.board.map((placement) => {
			const key = placement.zone + ":" + placement.playerId;
			const index = seen.get(key) ?? 0;
			seen.set(key, index + 1);
			return { placement, index, count: totals.get(key) ?? 1 };
		});
	}, [arena.board]);

	return <>
		<color attach="background" args={["#081713"]} />
		<ambientLight intensity={quality === "FULL" ? .68 : .86} />\n\t\t<hemisphereLight args={["#d8c89f", "#07120e", quality === "FULL" ? .48 : .34]} />
		<directionalLight position={[-3, 8, 5]} intensity={quality === "FULL" ? 2.35 : 1.85} color="#ffdfaa" castShadow={quality === "FULL"} shadow-mapSize={[1024, 1024]} />
		{quality === "FULL" && <pointLight position={[5, 5, -3]} color="#749887" intensity={6.5} distance={15} />}
		<ArenaMaterials quality={quality} />

		{(["LEFT", "CENTER", "RIGHT"] as Zone[]).map((zone) => <group key={zone} position={[zoneX[zone], .022, 0]}>
			<mesh receiveShadow onClick={() => onSelectZone(zone)}>
				<boxGeometry args={[2.72, .013, 4.18]} />
				<meshStandardMaterial color={selectedZone === zone ? "#34705a" : "#245241"} transparent opacity={selectedZone === zone ? .66 : .26} roughness={.98} />
			</mesh>
		</group>)}
		{[-1.45, 1.45].map((x) => <mesh key={x} position={[x, .035, 0]}>
			<boxGeometry args={[.012, .012, 4.45]} />
			<meshStandardMaterial color="#af9464" transparent opacity={.38} />
		</mesh>)}
		<mesh position={[0, .036, 0]}>
			<boxGeometry args={[8.12, .012, .015]} />
			<meshStandardMaterial color="#d0b373" transparent opacity={.48} />
		</mesh>

		{(["LEFT", "CENTER", "RIGHT"] as Zone[]).map((zone) => <BoardPlaque key={"label:" + zone} position={[zoneX[zone], .055, -2.24]} className="arena-board-zone-plaque">
			<div><span>{zoneLabels[zone]}</span><strong>{statLabels[arena.currentRules[zone]]}</strong></div>
			<small>PROCHAIN · {arena.nextRules ? statLabels[arena.nextRules[zone]] : "—"}</small>
		</BoardPlaque>)}
		<BoardPlaque position={[0, .058, -.08]} className="arena-board-turn-plaque"><span>TOUR {Math.min(arena.turn, 5)} / 5</span></BoardPlaque>
		<BoardPlaque position={[0, .055, -1.78]} className="arena-board-side-plaque opponent"><span>ADVERSAIRE</span></BoardPlaque>
		<BoardPlaque position={[0, .055, 1.78]} className="arena-board-side-plaque own"><span>VOUS</span></BoardPlaque>

		{grouped.map(({ placement, index, count }) => {
			const position = placementPosition(placement, ownId, index, count);
			return <PhysicalWikiCard
				key={placement.playerId + ":" + placement.card.id}
				placement={placement}
				definition={arena.visibleCards.find((entry) => entry.id === placement.card.id)?.definition}
				position={position}
				animate={animateIds.includes(placement.playerId + ":" + placement.card.id)}
				reduced={quality === "REDUCED"}
				onClick={() => onOpenCard(placement.card.id)}
			/>;
		})}

		<FocusTokens count={arena.focus} />
		<FocusTokens count={arena.opponentFocus} opponent />
		<InfluenceTokens score={arena.scores[ownId] ?? 0} />
		<InfluenceTokens score={Object.entries(arena.scores).find(([id]) => id !== ownId)?.[1] ?? 0} opponent />
		<PhysicalDeck />
	</>;
}
