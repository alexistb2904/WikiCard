import { WikiCard } from "../../components/WikiCard";
import type { ArenaState, Zone } from "./types";
import "./arena-2d-polish.css";

const labels: Record<Zone, string> = { LEFT: "GAUCHE", CENTER: "CENTRE", RIGHT: "DROITE" };
const statLabels = { attack: "ATK", defense: "DEF", power: "PWR" };

export function BattleFallback2D({
	arena,
	ownId,
	selectedZone,
	onSelectZone,
	onOpenCard,
}: {
	arena: ArenaState;
	ownId: string;
	selectedZone: Zone | null;
	onSelectZone(zone: Zone): void;
	onOpenCard(id: string): void;
}) {
	return (
		<div className="arena-board-2d" role="group" aria-label="Plateau de combat 2D">
			{(["LEFT", "CENTER", "RIGHT"] as Zone[]).map((zone) => {
				const all = arena.board.filter((entry) => entry.zone === zone);
				const ownCards = all.filter((entry) => entry.playerId === ownId);
				const opponentCards = all.filter((entry) => entry.playerId !== ownId);
				const ownValue = arena.zoneValues[zone]?.[ownId] ?? 0;
				const opponentValue = Object.entries(arena.zoneValues[zone] ?? {}).find(([id]) => id !== ownId)?.[1] ?? 0;
				return (
					<section className={"arena-2d-zone" + (selectedZone === zone ? " selected" : "")} key={zone}>
						<button type="button" className="arena-2d-zone-head" aria-pressed={selectedZone === zone} onClick={() => onSelectZone(zone)}>
							<div>
								<span>{labels[zone]}</span>
								<small>Après : {arena.nextRules ? statLabels[arena.nextRules[zone]] : "-"}</small>
							</div>
							<strong>{statLabels[arena.currentRules[zone]]}</strong>
							<em>
								<b>{ownValue}</b>
								<i>vs</i>
								<b>{opponentValue}</b>
							</em>
						</button>

						<div className="arena-2d-zone-body">
							<CardRow label="ADVERSAIRE" entries={opponentCards} arena={arena} onOpenCard={onOpenCard} />
							<div className="arena-2d-midline">
								<span>{statLabels[arena.currentRules[zone]]}</span>
							</div>
							<CardRow label="VOUS" entries={ownCards} arena={arena} onOpenCard={onOpenCard} />
						</div>
					</section>
				);
			})}
		</div>
	);
}

function CardRow({ label, entries, arena, onOpenCard }: { label: string; entries: ArenaState["board"]; arena: ArenaState; onOpenCard(id: string): void }) {
	return (
		<div className="arena-2d-row">
			<span className="arena-2d-row-label">{label}</span>
			<div className="arena-2d-card-strip" data-count={Math.min(entries.length, 3)}>
				{entries.length ? (
					entries.map((entry) => {
						const card = arena.visibleCards.find((visible) => visible.id === entry.card.id)?.definition;
						if (!card)
							return (
								<div className="arena-2d-hidden-card" key={entry.playerId + ":" + entry.card.id}>
									<span>W</span>
									<small>Carte révélée</small>
								</div>
							);
						return (
							<div className="arena-2d-placement-card" key={entry.playerId + ":" + entry.card.id}>
								<WikiCard card={card} compact effect="none" onClick={() => onOpenCard(entry.card.id)} />
							</div>
						);
					})
				) : (
					<div className="arena-2d-empty-slot">Aucune carte</div>
				)}
			</div>
		</div>
	);
}
