import { WikiCard } from "../../components/WikiCard";
import type { ArenaState, Zone } from "./types";

const labels: Record<Zone, string> = { LEFT: "GAUCHE", CENTER: "CENTRE", RIGHT: "DROITE" };
const statLabels = { attack: "ATK", defense: "DEF", power: "PWR" };

export function BattleFallback2D({ arena, ownId, selectedZone, onSelectZone, onOpenCard }: {
	arena: ArenaState; ownId: string; selectedZone: Zone | null; onSelectZone(zone: Zone): void; onOpenCard(id: string): void;
}) {
	return <div className="arena-board-2d" role="group" aria-label="Plateau de combat accessible">
		{(["LEFT", "CENTER", "RIGHT"] as Zone[]).map((zone) => <section className={`arena-2d-zone${selectedZone === zone ? " selected" : ""}`} key={zone}>
			<button type="button" className="arena-2d-zone-head" aria-pressed={selectedZone === zone} onClick={() => onSelectZone(zone)}>
				<span>{labels[zone]}</span>
				<strong>{statLabels[arena.currentRules[zone]]}</strong>
				<small>Prochain tour : {arena.nextRules ? statLabels[arena.nextRules[zone]] : "—"}</small>
			</button>
			<div className="arena-2d-placements">
				{arena.board.filter((entry) => entry.zone === zone).map((entry) => {
					const card = arena.visibleCards.find((visible) => visible.id === entry.card.id)?.definition;
					if (!card) return <div className="arena-2d-hidden-card" key={`${entry.playerId}:${entry.card.id}`}><span>W</span><small>Carte révélée</small></div>;
					return <div className="arena-2d-placement-card" data-owner={entry.playerId === ownId ? "self" : "opponent"} key={`${entry.playerId}:${entry.card.id}`}>
						<span className="arena-2d-owner">{entry.playerId === ownId ? "VOUS" : "ADVERSAIRE"}</span>
						<WikiCard card={card} compact effect="none" onClick={() => onOpenCard(entry.card.id)} />
					</div>;
				})}
			</div>
			<p><span>Vous {arena.zoneValues[zone]?.[ownId] ?? 0}</span><span>Adversaire {Object.entries(arena.zoneValues[zone] ?? {}).find(([id]) => id !== ownId)?.[1] ?? 0}</span></p>
		</section>)}
	</div>;
}
