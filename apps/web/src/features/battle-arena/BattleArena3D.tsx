import { Canvas } from "@react-three/fiber";
import { Component, Suspense, type ReactNode } from "react";
import { ArenaScene } from "./ArenaScene";
import type { ArenaQuality } from "./arenaQuality";
import type { ArenaState, Zone } from "./types";

class ArenaErrorBoundary extends Component<{ onFailure(): void; children: ReactNode }, { failed: boolean }> {
	state = { failed: false };
	static getDerivedStateFromError() { return { failed: true }; }
	componentDidCatch() { this.props.onFailure(); }
	render() { return this.state.failed ? <p role="status">Affichage 2D activé.</p> : this.props.children; }
}

export function BattleArena3D(props: {
	arena: ArenaState; ownId: string; quality: ArenaQuality; animateIds: string[]; selectedZone: Zone | null; resetViewKey: number;
	onSelectZone(zone: Zone): void; onOpenCard(cardId: string): void; onFailure(): void;
}) {
	return <ArenaErrorBoundary onFailure={props.onFailure}>
		<div className="arena-canvas" aria-hidden="true">
			<Suspense fallback={<div className="arena-canvas-loading">Installation du plateau…</div>}>
				<Canvas shadows={props.quality === "FULL"} frameloop="demand" dpr={props.quality === "FULL" ? [1, 1.5] : [1, 1.25]} camera={{ fov: 42, near: 0.1, far: 35 }} gl={{ antialias: props.quality === "FULL", powerPreference: props.quality === "FULL" ? "high-performance" : "low-power" }} onCreated={({ gl }) => {
					gl.domElement.addEventListener("webglcontextlost", props.onFailure, { once: true });
				}}>
					<ArenaScene {...props} />
				</Canvas>
			</Suspense>
		</div>
	</ArenaErrorBoundary>;
}
