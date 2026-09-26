import type { ArenaState, Zone } from "./types";

const labels: Record<Zone, string> = { LEFT: "GAUCHE", CENTER: "CENTRE", RIGHT: "DROITE" };
const statLabels = { attack: "ATK", defense: "DEF", power: "PWR" };

export function BattleFallback2D({ arena, ownId, selectedZone, onSelectZone, onOpenCard }: {
	arena: ArenaState; ownId: string; selectedZone: Zone | null; onSelectZone(zone: Zone): void; onOpenCard(id: string): void;
}) {
	return <div className="arena-board-2d" role="group" aria-label="Plateau de combat accessible">
		{(["LEFT", "CENTER", "RIGHT"] as Zone[]).map((zone) => <section className={`arena-2d-zone${selectedZone === zone ? " selected" : ""}`} key={zone}>
			<button type="button" aria-pressed={selectedZone === zone} onClick={() => onSelectZone(zone)}>
				<span>{labels[zone]}</span>
				<strong>{statLabels[arena.currentRules[zone]]}</strong>
				<small>Prochain tour : {arena.nextRules ? statLabels[arena.nextRules[zone]] : "—"}</small>
			</button>
			<div className="arena-2d-placements">
				{arena.board.filter((entry) => entry.zone === zone).map((entry) => {
					const card = arena.visibleCards.find((visible) => visible.id === entry.card.id)?.definition;
					return <button type="button" key={`${entry.playerId}:${entry.card.id}`} onClick={() => onOpenCard(entry.card.id)} aria-label={`Voir ${card?.article.title ?? "carte"} de ${entry.playerId === ownId ? "votre camp" : "l'adversaire"}`}>
						{card?.imageOverrideUrl || card?.article.imageUrl ? <img src={card.imageOverrideUrl || card.article.imageUrl || ""} loading="lazy" alt="" /> : <span className="arena-2d-card-back">W</span>}
						<span>{card?.article.title ?? "Carte"}</span>
					</button>;
				})}
			</div>
			<p><span>Vous {arena.zoneValues[zone]?.[ownId] ?? 0}</span><span>Adversaire {Object.entries(arena.zoneValues[zone] ?? {}).find(([id]) => id !== ownId)?.[1] ?? 0}</span></p>
		</section>)}
	</div>;
}
