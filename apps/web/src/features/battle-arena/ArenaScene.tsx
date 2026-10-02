import { useTexture } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { CanvasTexture, EquirectangularReflectionMapping, LinearFilter, Plane, Raycaster, RepeatWrapping, SRGBColorSpace, Vector2, Vector3 } from "three";
import { arenaAssets } from "./assetManifest";
import { PhysicalWikiCard } from "./PhysicalWikiCard";
import type { ArenaQuality } from "./arenaQuality";
import type { ArenaState, Placement, Stat, Zone } from "./types";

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
		return () => {
			scene.environment = null;
		};
	}, [wood, environment, quality, scene, invalidate]);
	return (
		<>
			<mesh receiveShadow position={[0, -0.24, 0]}>
				<boxGeometry args={[9.6, 0.42, 6.1]} />
				<meshStandardMaterial map={wood} color="#5a4034" roughness={0.46} />
			</mesh>
			<mesh receiveShadow position={[0, -0.015, 0]}>
				<boxGeometry args={[8.85, 0.06, 5.36]} />
				<meshStandardMaterial color="#194737" roughness={0.92} />
			</mesh>
			{[-4.46, 4.46].map((x) => (
				<mesh key={x} position={[x, 0.02, 0]}>
					<boxGeometry args={[0.028, 0.016, 5.38]} />
					<meshStandardMaterial color="#ad9164" metalness={0.65} roughness={0.4} />
				</mesh>
			))}
			{[-2.7, 2.7].map((z) => (
				<mesh key={z} position={[0, 0.02, z]}>
					<boxGeometry args={[8.95, 0.016, 0.028]} />
					<meshStandardMaterial color="#ad9164" metalness={0.65} roughness={0.4} />
				</mesh>
			))}
		</>
	);
}

function FocusTokens({ count, opponent = false }: { count: number; opponent?: boolean }) {
	return (
		<group position={[4.08, 0.085, opponent ? -2.27 : 2.27]}>
			{Array.from({ length: count }, (_, index) => (
				<mesh key={index} castShadow position={[0, 0, (opponent ? 1 : -1) * index * 0.27]}>
					<cylinderGeometry args={[0.12, 0.12, 0.035, 20]} />
					<meshStandardMaterial color={opponent ? "#597262" : "#b79a63"} metalness={0.65} roughness={0.42} />
				</mesh>
			))}
		</group>
	);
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
		ctx.font = "bold 125px \"WikiCard Display\", sans-serif";
		ctx.textAlign = "center";
		ctx.fillText("W", 128, 206);
		ctx.font = "bold 20px \"WikiCard Text\", sans-serif";
		ctx.fillText("WIKICARD", 128, 255);
		const texture = new CanvasTexture(canvas);
		texture.colorSpace = SRGBColorSpace;
		return texture;
	}, []);
	useEffect(() => () => back.dispose(), [back]);
	return (
		<group position={[-4.08, 0.05, 2.17]}>
			{[0, 1, 2].map((index) => (
				<mesh key={index} position={[0, index * 0.019, 0]} castShadow>
					<boxGeometry args={[0.52, 0.017, 0.76]} />
					<meshStandardMaterial color={index === 2 ? "#385c4c" : "#a58b61"} roughness={0.72} />
				</mesh>
			))}
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.061, 0]}>
				<planeGeometry args={[0.49, 0.72]} />
				<meshBasicMaterial map={back} />
			</mesh>
		</group>
	);
}

function InfluenceTokens({ score, opponent = false }: { score: number; opponent?: boolean }) {
	return (
		<group position={[opponent ? -4.07 : -3.33, 0.075, opponent ? -1.72 : 2.34]}>
			{Array.from({ length: Math.min(score, 15) }, (_, index) => {
				const column = index % 3;
				const row = Math.floor(index / 3);
				return (
					<mesh key={index} castShadow position={[column * 0.18, row * 0.006, (opponent ? 1 : -1) * row * 0.16]}>
						<cylinderGeometry args={[0.08, 0.08, 0.032, 16]} />
						<meshStandardMaterial color={opponent ? "#4e7562" : "#bea16b"} metalness={0.5} roughness={0.5} />
					</mesh>
				);
			})}
		</group>
	);
}

function BoardPlaque({
	position,
	title,
	value,
	subtitle,
	variant,
}: {
	position: [number, number, number];
	title: string;
	value?: string;
	subtitle?: string;
	variant: "zone" | "turn" | "side";
}) {
	const texture = useMemo(() => {
		const canvas = document.createElement("canvas");
		canvas.width = 512;
		canvas.height = variant === "zone" ? 180 : 112;
		const ctx = canvas.getContext("2d")!;
		ctx.fillStyle = "rgba(7,24,18,.95)";
		ctx.beginPath();
		ctx.roundRect(3, 3, 506, canvas.height - 6, variant === "zone" ? 27 : 54);
		ctx.fill();
		ctx.strokeStyle = "rgba(194,164,103,.82)";
		ctx.lineWidth = 5;
		ctx.stroke();
		ctx.textBaseline = "middle";
		if (variant === "zone") {
			ctx.fillStyle = "#e9dfca";
			ctx.font = "700 48px \"WikiCard Text\", sans-serif";
			ctx.fillText(title, 30, 66);
			ctx.fillStyle = "#d9bb78";
			ctx.font = "700 70px \"WikiCard Text\", sans-serif";
			ctx.textAlign = "right";
			ctx.fillText(value ?? "", 480, 69);
			ctx.textAlign = "left";
			ctx.fillStyle = "#b6c3b7";
			ctx.font = "700 30px \"WikiCard Text\", sans-serif";
			ctx.fillText(subtitle ?? "", 30, 139);
		} else {
			ctx.textAlign = "center";
			ctx.fillStyle = variant === "turn" ? "#e2c98f" : "#e9dfca";
			ctx.font = `700 ${variant === "turn" ? 54 : 48}px \"WikiCard Text\", sans-serif`;
			ctx.fillText(title, 256, 59);
		}
		const result = new CanvasTexture(canvas);
		result.colorSpace = SRGBColorSpace;
		result.minFilter = LinearFilter;
		return result;
	}, [title, value, subtitle, variant]);
	useEffect(() => () => texture.dispose(), [texture]);
	const width = variant === "zone" ? 1.65 : variant === "turn" ? 1.18 : 1.1;
	const height = variant === "zone" ? 0.58 : variant === "turn" ? 0.26 : 0.23;
	return (
		<mesh position={position} rotation={[-Math.PI / 2, 0, 0]} renderOrder={20}>
			<planeGeometry args={[width, height]} />
			<meshBasicMaterial map={texture} transparent toneMapped={false} depthWrite={false} />
		</mesh>
	);
}

function placementPosition(placement: Placement, ownId: string, index: number, count: number): [number, number, number] {
	const owned = placement.playerId === ownId;
	const rowSizes = count <= 3 ? [count] : count === 4 ? [2, 2] : [3, Math.max(1, count - 3)];
	const firstRowSize = rowSizes[0] ?? 1;
	const row = index < firstRowSize ? 0 : 1;
	const localIndex = row === 0 ? index : index - firstRowSize;
	const rowSize = rowSizes[row] ?? 1;
	const spacing = rowSize === 2 ? 1.04 : rowSize >= 3 ? 0.96 : 0;
	const offset = (localIndex - (rowSize - 1) / 2) * spacing;
	const z = count <= 3 ? (owned ? 0.98 : -0.98) : owned ? (row === 0 ? 0.67 : 1.98) : row === 0 ? -0.67 : -1.98;
	return [zoneX[placement.zone] + offset, 0.09 + row * 0.004 + localIndex * 0.001, z];
}

function ArenaCameraControls({ resetViewKey }: { resetViewKey: number }) {
	const { camera, gl, invalidate } = useThree();
	useEffect(() => {
		camera.position.set(0, 9.5, 2.55);
		camera.zoom = 1;
		camera.lookAt(0, 0, -0.05);
		camera.updateProjectionMatrix();
		camera.updateMatrixWorld();
		invalidate();
	}, [camera, invalidate, resetViewKey]);

	useEffect(() => {
		const canvas = gl.domElement;
		const raycaster = new Raycaster();
		const pointer = new Vector2();
		const table = new Plane(new Vector3(0, 1, 0), 0);
		const previous = new Vector3();
		const current = new Vector3();
		let draggingId: number | null = null;
		const onTable = (event: PointerEvent, result: Vector3) => {
			const rect = canvas.getBoundingClientRect();
			pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
			camera.updateMatrixWorld();
			raycaster.setFromCamera(pointer, camera);
			return raycaster.ray.intersectPlane(table, result) !== null;
		};
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1);
			camera.zoom = Math.min(2.4, Math.max(0.8, camera.zoom * Math.exp(-pixels * 0.001)));
			camera.updateProjectionMatrix();
			invalidate();
		};
		const onPointerDown = (event: PointerEvent) => {
			if (event.button !== 2 || !onTable(event, previous)) return;
			event.preventDefault();
			draggingId = event.pointerId;
			canvas.setPointerCapture(event.pointerId);
			canvas.style.cursor = "grabbing";
		};
		const onPointerMove = (event: PointerEvent) => {
			if (draggingId !== event.pointerId || !onTable(event, current)) return;
			camera.position.x += previous.x - current.x;
			camera.position.z += previous.z - current.z;
			camera.updateMatrixWorld();
			onTable(event, previous);
			invalidate();
		};
		const stopDragging = (event: PointerEvent) => {
			if (draggingId !== event.pointerId) return;
			draggingId = null;
			canvas.style.cursor = "";
			if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
		};
		const preventMenu = (event: MouseEvent) => event.preventDefault();
		canvas.addEventListener("wheel", onWheel, { passive: false });
		canvas.addEventListener("pointerdown", onPointerDown);
		canvas.addEventListener("pointermove", onPointerMove);
		canvas.addEventListener("pointerup", stopDragging);
		canvas.addEventListener("pointercancel", stopDragging);
		canvas.addEventListener("lostpointercapture", stopDragging);
		canvas.addEventListener("contextmenu", preventMenu);
		return () => {
			canvas.removeEventListener("wheel", onWheel);
			canvas.removeEventListener("pointerdown", onPointerDown);
			canvas.removeEventListener("pointermove", onPointerMove);
			canvas.removeEventListener("pointerup", stopDragging);
			canvas.removeEventListener("pointercancel", stopDragging);
			canvas.removeEventListener("lostpointercapture", stopDragging);
			canvas.removeEventListener("contextmenu", preventMenu);
			canvas.style.cursor = "";
		};
	}, [camera, gl, invalidate]);
	return null;
}

export function ArenaScene({
	arena,
	ownId,
	quality,
	animateIds,
	selectedZone,
	onSelectZone,
	onOpenCard,
	resetViewKey,
}: {
	arena: ArenaState;
	ownId: string;
	quality: ArenaQuality;
	animateIds: string[];
	selectedZone: Zone | null;
	onSelectZone(zone: Zone): void;
	onOpenCard(cardId: string): void;
	resetViewKey: number;
}) {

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

	return (
		<>
			<ArenaCameraControls resetViewKey={resetViewKey} />
			<color attach="background" args={["#081713"]} />
			<ambientLight intensity={quality === "FULL" ? 0.68 : 0.86} />

			<hemisphereLight args={["#d8c89f", "#07120e", quality === "FULL" ? 0.48 : 0.34]} />
			<directionalLight position={[-3, 8, 5]} intensity={quality === "FULL" ? 2.35 : 1.85} color="#ffdfaa" castShadow={quality === "FULL"} shadow-mapSize={[1024, 1024]} />
			{quality === "FULL" && <pointLight position={[5, 5, -3]} color="#749887" intensity={6.5} distance={15} />}
			<ArenaMaterials quality={quality} />
			{(["LEFT", "CENTER", "RIGHT"] as Zone[]).map((zone) => (
				<group key={zone} position={[zoneX[zone], 0.022, 0]}>
					<mesh receiveShadow onClick={() => onSelectZone(zone)}>
						<boxGeometry args={[2.72, 0.013, 4.18]} />
						<meshStandardMaterial color={selectedZone === zone ? "#34705a" : "#245241"} transparent opacity={selectedZone === zone ? 0.66 : 0.26} roughness={0.98} />
					</mesh>
				</group>
			))}
			{[-1.45, 1.45].map((x) => (
				<mesh key={x} position={[x, 0.035, 0]}>
					<boxGeometry args={[0.012, 0.012, 4.45]} />
					<meshStandardMaterial color="#af9464" transparent opacity={0.38} />
				</mesh>
			))}
			<mesh position={[0, 0.036, 0]}>
				<boxGeometry args={[8.12, 0.012, 0.015]} />
				<meshStandardMaterial color="#d0b373" transparent opacity={0.48} />
			</mesh>
			{(["LEFT", "CENTER", "RIGHT"] as Zone[]).map((zone) => (
				<BoardPlaque
					key={"label:" + zone}
					position={[zoneX[zone], 0.055, -2.24]}
					variant="zone"
					title={zoneLabels[zone]}
					value={statLabels[arena.currentRules[zone]]}
					subtitle={`PROCHAIN · ${arena.nextRules ? statLabels[arena.nextRules[zone]] : "-"}`}
				/>
			))}
			<BoardPlaque position={[0, 0.058, -0.08]} variant="turn" title={`TOUR ${Math.min(arena.turn, 5)} / 5`} />
			<BoardPlaque position={[0, 0.055, -1.78]} variant="side" title="ADVERSAIRE" />
			<BoardPlaque position={[0, 0.055, 1.78]} variant="side" title="VOUS" />
			{grouped.map(({ placement, index, count }) => {
				const position = placementPosition(placement, ownId, index, count);
				return (
					<PhysicalWikiCard
						key={placement.playerId + ":" + placement.card.id}
						placement={placement}
						definition={arena.visibleCards.find((entry) => entry.id === placement.card.id)?.definition}
						position={position}
						animate={animateIds.includes(placement.playerId + ":" + placement.card.id)}
						reduced={quality === "REDUCED"}
						onClick={() => onOpenCard(placement.card.id)}
					/>
				);
			})}
			<FocusTokens count={arena.focus} />
			<FocusTokens count={arena.opponentFocus} opponent />
			<InfluenceTokens score={arena.scores[ownId] ?? 0} />
			<InfluenceTokens score={Object.entries(arena.scores).find(([id]) => id !== ownId)?.[1] ?? 0} opponent />
			<PhysicalDeck />
		</>
	);
}
