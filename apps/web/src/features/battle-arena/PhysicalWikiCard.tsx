import { Html, RoundedBox } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Group, Vector3 } from "three";
import type { CardDefinition, Rarity } from "../../lib/types";
import { ArenaBoardCardFace } from "./ArenaBoardCardFace";
import type { Placement } from "./types";

const shellColor: Record<Rarity, string> = {
	BASIC: "#989b95",
	COMMON: "#6faa83",
	ULTRA_COMMON: "#55b9ae",
	RARE: "#6d98c9",
	ULTRA_RARE: "#b499d2",
	LEGENDARY: "#b58b80".replace("#b58b80", "#b58b3d"),
	MYTHIC: "#b65d80",
};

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
		<RoundedBox args={[.92, .025, 1.28]} radius={.035} smoothness={3} castShadow receiveShadow>
			<meshPhysicalMaterial
				color={shellColor[rarity]}
				roughness={rarity === "BASIC" ? .8 : .48}
				metalness={rarity === "LEGENDARY" || rarity === "MYTHIC" ? .28 : .08}
				clearcoat={rarity === "ULTRA_RARE" || rarity === "LEGENDARY" || rarity === "MYTHIC" ? .42 : .12}
				clearcoatRoughness={.38}
			/>
		</RoundedBox>

		<Html
			transform
			center
			position={[0, .016, 0]}
			rotation={[-Math.PI / 2, 0, 0]}
			scale={.002}
			zIndexRange={[40, 10]}
			style={{ pointerEvents: "none", userSelect: "none" }}>
			<ArenaBoardCardFace placement={placement} definition={definition} />
		</Html>

		<mesh position={[0, -.014, 0]} rotation={[Math.PI / 2, 0, 0]}>
			<planeGeometry args={[.86, 1.21]} />
			<meshStandardMaterial color="#173d30" roughness={.64} metalness={.08} />
		</mesh>
	</group>;
}
