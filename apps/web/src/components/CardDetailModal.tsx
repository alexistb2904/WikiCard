import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { BookOpen, Coins, ExternalLink, Image as ImageIcon, Info, ShieldCheck, Sparkles, Sword, TrendingUp } from "lucide-react";
import { api } from "../lib/api";
import type { CardDefinition } from "../lib/types";
import { WikiCard } from "./WikiCard";
import { Modal } from "./ui";
import { ReportAction } from "./ReportAction";

interface CardDetailModalProps {
	card: CardDefinition | null;
	onClose(): void;
	contextLabel?: string;
	className?: string;
	actions?: ReactNode;
}

const rarityNames: Record<CardDefinition["rarity"], string> = {
	BASIC: "Basique",
	COMMON: "Commune",
	ULTRA_COMMON: "Ultra commune",
	RARE: "Rare",
	ULTRA_RARE: "Ultra rare",
	LEGENDARY: "Légendaire",
	MYTHIC: "Mythique",
};

function formatNumber(value: number | string) {
	const parsed = Number(value);
	return Number.isFinite(parsed) ? new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(parsed) : String(value);
}

export function CardDetailModal({ card, onClose, contextLabel, className, actions }: CardDetailModalProps) {
	const me = useQuery({
		queryKey: ["me"],
		queryFn: () => api<{ role: "USER" | "VIP" | "ADMIN" }>("/me"),
		staleTime: 60_000,
		enabled: Boolean(card),
	});
	const isAdmin = me.data?.role === "ADMIN";
	const resolvedOwnedCount = card?._count?.instances;

	return (
		<Modal open={Boolean(card)} onClose={onClose} className={`card-detail-modal${className ? ` ${className}` : ""}`} hideTitle {...(card ? { title: card.article.title } : {})}>
			{card && (
				<>
					<div className="card-detail player-card-detail">
						<div className="card-detail-art">
							<WikiCard card={card} effect="detail" />
							<div className="card-detail-badges">
								<span className={`rarity-token rarity-${card.rarity.toLowerCase().replaceAll("_", "-")}`}>{rarityNames[card.rarity]}</span>
								{contextLabel ? (
									<span>{contextLabel}</span>
								) : resolvedOwnedCount !== undefined ? (
									<span>{resolvedOwnedCount > 0 ? `×${resolvedOwnedCount} possédée${resolvedOwnedCount > 1 ? "s" : ""}` : "Pas encore obtenue"}</span>
								) : null}
							</div>
						</div>

						<div className="card-detail-copy player-card-copy">
							<div className="card-detail-intro">
								<span className="eyebrow">FICHE CARTE</span>
								<h3>{card.article.title}</h3>
								<p>{card.article.description || "Cette carte est liée à un article de Wikipédia en français. Ouvrez la source pour en savoir plus."}</p>
							</div>

							<div className="card-player-stats" aria-label="Statistiques de la carte">
								<div className="stat-attack">
									<Sword size={17} />
									<small>Attaque</small>
									<strong>{formatNumber(card.attack)}</strong>
									<span>ATK</span>
								</div>
								<div className="stat-defense">
									<ShieldCheck size={17} />
									<small>Défense</small>
									<strong>{formatNumber(card.defense)}</strong>
									<span>DEF</span>
								</div>
								<div className="stat-power">
									<Sparkles size={17} />
									<small>Puissance</small>
									<strong>{formatNumber(card.power)}</strong>
									<span>PWR</span>
								</div>
								<div className="stat-value">
									<Coins size={17} />
									<small>Cote actuelle</small>
									<strong>{formatNumber(card.marketValue)}</strong>
									<span>CR</span>
								</div>
							</div>

							<section className="card-detail-section card-description-section">
								<div className="card-detail-section-title">
									<Info size={16} />
									<div>
										<span className="eyebrow">DESCRIPTION</span>
										<h4>À propos de cette carte</h4>
									</div>
								</div>
								<p>{card.article.description || "Le résumé encyclopédique n’est pas disponible pour cette carte."}</p>
								<div className="card-facts">
									<span>
										<TrendingUp size={14} />
										{card.article.avgDailyViews365d > 0 ? (
											<>
												<b>{formatNumber(card.article.avgDailyViews365d)}</b> vues/jour sur 1 an
											</>
										) : (
											"Vues non disponibles"
										)}
									</span>
									<span>
										<Coins size={14} />
										<b>{formatNumber(card.baseValue)}</b> valeur de base
									</span>
								</div>
							</section>

							<section className="card-detail-section card-rights-section">
								<div className="card-detail-section-title">
									<BookOpen size={16} />
									<div>
										<span className="eyebrow">SOURCE</span>
										<h4>Provenance & droits</h4>
									</div>
								</div>
								<p>
									Le résumé encyclopédique provient de Wikipédia en français. L’attribution et la licence du texte sont indiquées sur la page source. Les
									illustrations Wikimedia peuvent avoir leur propre licence et leurs propres crédits.
								</p>
								<div className="card-source-links">
									<a href={card.article.url} target="_blank" rel="noreferrer">
										<BookOpen size={15} />
										Article Wikipédia
										<ExternalLink size={13} />
									</a>
									{(card.imageOverrideUrl ?? card.article.imageUrl) && (
										<a href={card.imageOverrideUrl ?? card.article.imageUrl ?? "#"} target="_blank" rel="noreferrer">
											<ImageIcon size={15} />
											Source de l’image
											<ExternalLink size={13} />
										</a>
									)}
								</div>
							</section>

							{isAdmin && card.rarityScore !== undefined && card.rarityFactors && (
								<details className="rarity-admin-debug">
									<summary>
										<ShieldCheck size={15} />
										<span>Diagnostic rareté - admin</span>
										<strong>{Math.round(card.rarityScore * 100)}/100</strong>
									</summary>
									<div className="rarity-debug-body">
										<p>
											{card.rarityFactors.pageviewsAvailable ? "Vues disponibles pour ce calcul." : "Classement estimé sans données de vues."} Ces signaux
											servent au moteur interne de rareté et ne sont pas affichés aux joueurs.
										</p>
										{Object.entries(card.rarityFactors)
											.filter(([name]) => name !== "pageviewsAvailable")
											.sort((a, b) => b[1] - a[1])
											.slice(0, 8)
											.map(([name, value]) => (
												<div className="factor" key={name}>
													<span>{name.replace(/([A-Z])/g, " $1")}</span>
													<b>{Math.round(value * 100)}%</b>
												</div>
											))}
									</div>
								</details>
							)}
						</div>
					</div>
					<div className="card-detail-actions-footer">
						<div className="card-detail-report-action">
							<ReportAction targetType="CARD" targetId={card.id} label="Signaler cette carte" />
						</div>
						{actions && <div className="card-detail-owner-actions">{actions}</div>}
					</div>
				</>
			)}
		</Modal>
	);
}
