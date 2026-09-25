import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, Clock3, Coins, ExternalLink, Flame, Gavel, Image as ImageIcon, Info, Minus, Plus, Search, ShieldCheck, ShoppingBag, Sparkles, Sword, TrendingUp, UserRound } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { api, idempotencyKey } from "../lib/api";
import { requestPushNotificationsFromGameplayAction } from "../lib/pwa";
import type { CardDefinition } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
import { Button, Modal, Panel } from "../components/ui";
import { playTone } from "../stores/audio";

interface Auction {
	id: string;
	currentPrice: string;
	minimumIncrement: string;
	endsAt: string;
	seller: { id: string; username: string; avatarUrl?: string | null; level: number };
	cardInstance: { definition: CardDefinition };
	_count: { bids: number };
}
interface SellableGroup {
	definition: CardDefinition;
	count: number;
	instances: Array<{ id: string; serialNumber: string }>;
}
function remainingMs(end: string) {
	return new Date(end).getTime() - Date.now();
}
function remaining(end: string) {
	const ms = remainingMs(end);
	if (ms <= 0) return "Terminé";
	const h = Math.floor(ms / 3_600_000);
	const m = Math.floor((ms % 3_600_000) / 60_000);
	return h ? `${h}h ${m}m` : `${m} min`;
}

export function MarketPage() {
	const qc = useQueryClient();
	const [sellOpen, setSellOpen] = useState(false);
	const [selected, setSelected] = useState<Auction | null>(null);
	const [detailCard, setDetailCard] = useState<CardDefinition | null>(null);
	const [selectedDefinitionId, setSelectedDefinitionId] = useState<string | null>(null);
	const [quantity, setQuantity] = useState(1);
	const [startingPrice, setStartingPrice] = useState("");
	const [durationMinutes, setDurationMinutes] = useState(1440);
	const [page, setPage] = useState(1);
	const [cardPage, setCardPage] = useState(1);
	const [marketSearch, setMarketSearch] = useState("");
	const [marketView, setMarketView] = useState<"all" | "ending" | "mine">("all");
	const [marketSort, setMarketSort] = useState<"ending" | "priceAsc" | "priceDesc" | "bids">("ending");
	const me = useQuery({ queryKey: ["me"], queryFn: () => api<{ username: string }>("/me"), staleTime: 60_000 });
	const query = useQuery({
		queryKey: ["market", page],
		queryFn: () => api<{ items: Auction[]; pages: number; total: number }>(`/market?page=${page}&limit=24`),
		refetchInterval: 15_000,
	});
	const sellable = useQuery({
		queryKey: ["market-sellable", cardPage],
		queryFn: () => api<{ items: SellableGroup[]; pages: number; total: number }>(`/market/sellable?page=${cardPage}&limit=12`),
		enabled: sellOpen,
	});
	const selectedGroup = useMemo(() => sellable.data?.items.find((group) => group.definition.id === selectedDefinitionId) ?? null, [sellable.data, selectedDefinitionId]);
	const quantityMax = Math.min(20, selectedGroup?.instances.length ?? 1);
	const selectedImage = selectedGroup?.definition.imageOverrideUrl ?? selectedGroup?.definition.article.imageUrl ?? null;
	const totalStartingPrice = useMemo(() => {
		if (!selectedGroup || !startingPrice || !/^\d+$/.test(startingPrice)) return null;
		try {
			return BigInt(startingPrice) * BigInt(quantity);
		} catch {
			return null;
		}
	}, [quantity, selectedGroup, startingPrice]);

	const create = useMutation({
		mutationFn: (form: FormData) => {
			if (!selectedGroup) throw new Error("Sélectionnez une carte.");
			return api("/market/auctions/batch", {
				method: "POST",
				body: JSON.stringify({
					cardInstanceIds: selectedGroup.instances.slice(0, quantity).map((instance) => instance.id),
					startingPrice: String(form.get("price")),
					durationMinutes: Number(form.get("duration")),
				}),
			});
		},
		onSuccess: async () => {
			playTone("success");
			setSellOpen(false);
			setSelectedDefinitionId(null);
			setQuantity(1);
			setStartingPrice("");
			setDurationMinutes(1440);
			await Promise.all([
				qc.invalidateQueries({ queryKey: ["market"] }),
				qc.invalidateQueries({ queryKey: ["market-sellable"] }),
				qc.invalidateQueries({ queryKey: ["collection"] }),
				qc.invalidateQueries({ queryKey: ["quests"] }),
			]);
		},
	});
	const bid = useMutation({
		mutationFn: (amount: string) =>
			api(`/market/auctions/${selected?.id}/bids`, { method: "POST", headers: { "idempotency-key": idempotencyKey() }, body: JSON.stringify({ amount }) }),
		onSuccess: async () => {
			playTone("coin");
			setSelected(null);
			await qc.invalidateQueries({ queryKey: ["market"] });
			await qc.invalidateQueries({ queryKey: ["me"] });
		},
	});
	const minimum = selected ? BigInt(selected.currentPrice) + BigInt(selected._count.bids ? selected.minimumIncrement : 0) : 0n;
	const visibleAuctions = useMemo(() => {
		const needle = marketSearch.trim().toLocaleLowerCase("fr-FR");
		const items = [...(query.data?.items ?? [])].filter((auction) => {
			if (marketView === "ending" && remainingMs(auction.endsAt) > 60 * 60_000) return false;
			if (marketView === "mine" && auction.seller.username !== me.data?.username) return false;
			if (!needle) return true;
			return (
				auction.cardInstance.definition.article.title.toLocaleLowerCase("fr-FR").includes(needle) ||
				auction.seller.username.toLocaleLowerCase("fr-FR").includes(needle) ||
				auction.cardInstance.definition.rarity.toLocaleLowerCase("fr-FR").replaceAll("_", " ").includes(needle)
			);
		});
		items.sort((a, b) => {
			if (marketSort === "priceAsc") return Number(BigInt(a.currentPrice) - BigInt(b.currentPrice));
			if (marketSort === "priceDesc") return Number(BigInt(b.currentPrice) - BigInt(a.currentPrice));
			if (marketSort === "bids") return b._count.bids - a._count.bids;
			return new Date(a.endsAt).getTime() - new Date(b.endsAt).getTime();
		});
		return items;
	}, [marketSearch, marketSort, marketView, me.data?.username, query.data?.items]);
	const marketBidCount = useMemo(() => (query.data?.items ?? []).reduce((sum, auction) => sum + auction._count.bids, 0), [query.data?.items]);
	const endingSoonCount = useMemo(
		() => (query.data?.items ?? []).filter((auction) => remainingMs(auction.endsAt) > 0 && remainingMs(auction.endsAt) <= 60 * 60_000).length,
		[query.data?.items],
	);
	const hottestAuctionId = useMemo(() => {
		const hottest = [...(query.data?.items ?? [])].sort((a, b) => b._count.bids - a._count.bids)[0];
		return hottest && hottest._count.bids >= 2 ? hottest.id : null;
	}, [query.data?.items]);

	function chooseSellableCard(definitionId: string) {
		setSelectedDefinitionId(definitionId);
		setQuantity(1);
		setStartingPrice("");
	}

	function openSell() {
		setCardPage(1);
		setSelectedDefinitionId(null);
		setQuantity(1);
		setStartingPrice("");
		setDurationMinutes(1440);
		setSellOpen(true);
	}

	return (
		<div className="page market-page">
			<header className="page-header">
				<div>
					<span className="eyebrow">HÔTEL DES VENTES</span>
					<h1>Marché</h1>
					<p>Choisissez les cartes que vous voulez proposer, fixez le prix et laissez les autres joueurs enchérir.</p>
				</div>
				<Button onClick={openSell}>
					<Plus size={17} />
					Mettre en vente
				</Button>
			</header>

			{query.isError && (
				<Panel>
					<p className="form-error" role="alert">
						{query.error.message}
					</p>
				</Panel>
			)}
			<section className="market-ticker" aria-label="Activité du marché">
				<div>
					<span className="market-ticker-icon"><Sparkles size={17} /></span>
					<p><small>LOTS ACTIFS</small><strong>{query.data?.total ?? 0}</strong></p>
				</div>
				<div>
					<span className="market-ticker-icon"><TrendingUp size={17} /></span>
					<p><small>OFFRES SUR CETTE PAGE</small><strong>{marketBidCount}</strong></p>
				</div>
				<div>
					<span className="market-ticker-icon"><Flame size={17} /></span>
					<p><small>FIN &lt; 1 HEURE</small><strong>{endingSoonCount}</strong></p>
				</div>
				<div className="market-ticker-copy">
					<small>LA SALLE DES VENTES</small>
					<span>Chaque lot est unique. Observez, enchérissez, laissez courir.</span>
				</div>
			</section>

			<div className="market-toolbar-rework">
				<label className="market-search">
					<Search size={16} />
					<input value={marketSearch} onChange={(event) => setMarketSearch(event.target.value)} placeholder="Carte, vendeur ou rareté…" />
				</label>
				<div className="market-view-tabs" role="group" aria-label="Filtrer les enchères">
					<button className={marketView === "all" ? "active" : ""} onClick={() => setMarketView("all")} type="button">Tout</button>
					<button className={marketView === "ending" ? "active" : ""} onClick={() => setMarketView("ending")} type="button"><Clock3 size={13} /> Fin bientôt</button>
					<button className={marketView === "mine" ? "active" : ""} onClick={() => setMarketView("mine")} type="button"><UserRound size={13} /> Mes ventes</button>
				</div>
				<label className="market-sort">
					<span>Trier</span>
					<select value={marketSort} onChange={(event) => setMarketSort(event.target.value as typeof marketSort)}>
						<option value="ending">Fin la plus proche</option>
						<option value="bids">Plus disputées</option>
						<option value="priceAsc">Prix croissant</option>
						<option value="priceDesc">Prix décroissant</option>
					</select>
				</label>
			</div>

			<div className="market-grid market-grid-rework">
				{visibleAuctions.map((auction, index) => {
					const own = auction.seller.username === me.data?.username;
					const endingSoon = remainingMs(auction.endsAt) > 0 && remainingMs(auction.endsAt) <= 60 * 60_000;
					const hot = auction.id === hottestAuctionId;
					return (
						<article className={`auction-lot ${own ? "own" : ""} ${hot ? "hot" : ""} ${endingSoon ? "ending" : ""}`} key={auction.id}>
							<div className="auction-lot-number">
								<span>LOT</span>
								<strong>{String((page - 1) * 24 + index + 1).padStart(3, "0")}</strong>
							</div>
							<div className="auction-lot-card">
								<WikiCard card={auction.cardInstance.definition} compact onClick={() => setDetailCard(auction.cardInstance.definition)} />
								<button type="button" className="auction-card-open-hint" onClick={() => setDetailCard(auction.cardInstance.definition)}>
									<Info size={13} /> Voir les détails
								</button>
							</div>
							<div className="auction-lot-body">
								<div className="auction-lot-head">
									<div>
										<span className="auction-rarity">{auction.cardInstance.definition.rarity.replaceAll("_", " ")}</span>
										<h2>{auction.cardInstance.definition.article.title}</h2>
									</div>
									<div className="auction-lot-badges">
										{hot && <span className="hot"><Flame size={12} /> Disputée</span>}
										{endingSoon && <span className="ending"><Clock3 size={12} /> Dernière chance</span>}
										{own && <span className="own">Votre lot</span>}
									</div>
								</div>
								<div className="auction-lot-stats">
									<div>
										<small>ENCHÈRE ACTUELLE</small>
										<strong><Coins size={15} /> {auction.currentPrice} C</strong>
									</div>
									<div>
										<small>OFFRES</small>
										<strong>{auction._count.bids}</strong>
									</div>
									<div>
										<small>FIN</small>
										<strong><Clock3 size={14} /> {remaining(auction.endsAt)}</strong>
									</div>
								</div>
								<div className="auction-lot-footer">
									<Link
										to="/user/$username"
										params={{ username: auction.seller.username }}
										className="auction-seller-link"
										aria-label={`Voir le profil de @${auction.seller.username}`}
									>
										<span className="auction-seller-avatar">
											{auction.seller.avatarUrl ? <img src={auction.seller.avatarUrl} alt="" /> : auction.seller.username.slice(0, 1).toUpperCase()}
										</span>
										<span>
											<small>Vendeur</small>
											<b>@{auction.seller.username}</b>
										</span>
									</Link>
									<Button className="auction-bid" disabled={own} onClick={() => setSelected(auction)}>
										<Gavel size={15} />
										{own ? "Votre vente" : auction._count.bids > 0 ? "Surenchérir" : "Ouvrir l’enchère"}
									</Button>
								</div>
							</div>
						</article>
					);
				})}
			</div>
			{query.data?.items.length === 0 && (
				<Panel>
					<p className="muted">Aucune enchère active. Vous pouvez ouvrir le marché avec une de vos cartes.</p>
				</Panel>
			)}
			{query.data?.items.length !== 0 && visibleAuctions.length === 0 && (
				<div className="market-no-results">
					<Search size={22} />
					<strong>Aucun lot ne correspond à ce filtre.</strong>
					<button type="button" onClick={() => { setMarketSearch(""); setMarketView("all"); }}>Réinitialiser</button>
				</div>
			)}

			{(query.data?.pages ?? 0) > 1 && (
				<nav className="catalog-pagination" aria-label="Pages du marché">
					<button disabled={page === 1} onClick={() => setPage(page - 1)}>
						Précédent
					</button>
					<span>
						Page {page} sur {query.data?.pages}
					</span>
					<button disabled={page >= (query.data?.pages ?? 0)} onClick={() => setPage(page + 1)}>
						Suivant
					</button>
				</nav>
			)}

			<Modal open={sellOpen} onClose={() => setSellOpen(false)} title="Mettre des cartes en vente" className="sell-card-modal">
				<form
					className="sell-card-flow"
					onSubmit={(event: FormEvent<HTMLFormElement>) => {
						event.preventDefault();
						requestPushNotificationsFromGameplayAction();
						create.mutate(new FormData(event.currentTarget));
					}}>
					<section className="sell-card-step" aria-labelledby="sell-card-picker-title">
						<div className="sell-step-heading">
							<div>
								<span>1</span>
								<div>
									<b id="sell-card-picker-title">Choisissez une carte</b>
									<small>Sélectionnez un type de carte parmi vos exemplaires réellement disponibles.</small>
								</div>
							</div>
							<strong>{sellable.data?.total ?? 0} types disponibles</strong>
						</div>

						<div className="sell-card-catalog">
							{sellable.isPending && (
								<div className="sell-loading" role="status">
									<ShoppingBag size={20} />
									<span>Chargement de votre collection…</span>
								</div>
							)}
							<div className="sell-picker-grid">
								{sellable.data?.items.map((group) => {
									const active = selectedDefinitionId === group.definition.id;
									const choose = () => chooseSellableCard(group.definition.id);
									return (
										<div key={group.definition.id} className={`sell-card-choice ${active ? "selected" : ""}`}>
											<div className="sell-card-visual">
												<WikiCard card={group.definition} compact onClick={choose} />
												{active && (
													<span className="sell-selected-badge" aria-hidden="true">
														<Check size={15} />
													</span>
												)}
											</div>
											<div className="sell-choice-meta">
												<div>
													<b>{group.definition.article.title}</b>
													<span>
														{group.count} exemplaire{group.count > 1 ? "s" : ""} disponible{group.count > 1 ? "s" : ""}
													</span>
												</div>
												<button type="button" className={active ? "active" : ""} onClick={choose} aria-pressed={active}>
													{active ? (
														<>
															<Check size={13} /> Choisie
														</>
													) : (
														"Choisir"
													)}
												</button>
											</div>
										</div>
									);
								})}
							</div>

							{sellable.data?.items.length === 0 && (
								<div className="sell-empty">
									<ShoppingBag />
									<b>Aucune carte disponible</b>
									<span>Les cartes déjà en deck, verrouillées ou en enchère ne peuvent pas être vendues.</span>
								</div>
							)}

							{(sellable.data?.pages ?? 0) > 1 && (
								<nav className="sell-pagination" aria-label="Pages de cartes disponibles">
									<button
										type="button"
										disabled={cardPage === 1}
										onClick={() => {
											setCardPage((value) => value - 1);
											setSelectedDefinitionId(null);
											setQuantity(1);
											setStartingPrice("");
										}}>
										Précédent
									</button>
									<span>
										Page <strong>{cardPage}</strong> sur {sellable.data?.pages}
									</span>
									<button
										type="button"
										disabled={cardPage >= (sellable.data?.pages ?? 0)}
										onClick={() => {
											setCardPage((value) => value + 1);
											setSelectedDefinitionId(null);
											setQuantity(1);
											setStartingPrice("");
										}}>
										Suivant
									</button>
								</nav>
							)}
						</div>
					</section>

					<aside className={`sell-card-config ${selectedGroup ? "ready" : ""}`} aria-labelledby="sell-card-config-title">
						<div className="sell-step-heading">
							<div>
								<span>2</span>
								<div>
									<b id="sell-card-config-title">Préparez l’enchère</b>
									<small>Quantité, prix de départ et durée.</small>
								</div>
							</div>
						</div>

						{selectedGroup ? (
							<div className="sell-selection-summary">
								<div className="sell-selection-art">
									{selectedImage ? <img src={selectedImage} alt="" /> : <BookOpen size={24} />}
								</div>
								<div>
									<small>CARTE SÉLECTIONNÉE</small>
									<strong>{selectedGroup.definition.article.title}</strong>
									<span>
										PWR {selectedGroup.definition.power} · {selectedGroup.count} disponible{selectedGroup.count > 1 ? "s" : ""}
									</span>
								</div>
								<span className="sell-selection-check">
									<Check size={16} />
								</span>
							</div>
						) : (
							<div className="sell-selection-summary empty">
								<div className="sell-selection-art">
									<ShoppingBag size={22} />
								</div>
								<div>
									<small>EN ATTENTE</small>
									<strong>Aucune carte sélectionnée</strong>
									<span>Choisissez une carte à gauche pour continuer.</span>
								</div>
							</div>
						)}

						<div className="sell-field-group">
							<div className="sell-field-heading">
								<label>Nombre d’exemplaires</label>
								<span>{selectedGroup ? `${selectedGroup.count} disponible${selectedGroup.count > 1 ? "s" : ""}` : "—"}</span>
							</div>
							<div className="sell-quantity">
								<button type="button" aria-label="Retirer un exemplaire" disabled={!selectedGroup || quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))}>
									<Minus size={16} />
								</button>
								<strong>{selectedGroup ? quantity : "—"}</strong>
								<button type="button" aria-label="Ajouter un exemplaire" disabled={!selectedGroup || quantity >= quantityMax} onClick={() => setQuantity((value) => Math.min(quantityMax, value + 1))}>
									<Plus size={16} />
								</button>
							</div>
							<small className="sell-field-note">{selectedGroup ? `Maximum ${quantityMax} exemplaire${quantityMax > 1 ? "s" : ""} par mise en vente.` : "Sélectionnez d’abord une carte."}</small>
						</div>

						<div className="sell-field-group">
							<label htmlFor="sell-starting-price">Prix de départ par carte</label>
							<div className="input-with-icon">
								<Coins size={16} />
								<input
									id="sell-starting-price"
									name="price"
									type="number"
									min="1"
									step="1"
									value={startingPrice}
									onChange={(event) => setStartingPrice(event.target.value)}
									placeholder="Ex. 250"
									required
									disabled={!selectedGroup}
								/>
							</div>
							<small className="sell-field-note">Chaque exemplaire sera créé comme une enchère distincte au même prix de départ.</small>
						</div>

						<div className="sell-field-group">
							<label>Durée de l’enchère</label>
							<input type="hidden" name="duration" value={durationMinutes} />
							<div className="sell-duration-options" role="group" aria-label="Durée de l’enchère">
								{[
									[60, "1 h"],
									[360, "6 h"],
									[1440, "24 h"],
									[10080, "7 j"],
								].map(([value, label]) => (
									<button
										key={value}
										type="button"
										className={durationMinutes === value ? "active" : ""}
										aria-pressed={durationMinutes === value}
										disabled={!selectedGroup}
										onClick={() => setDurationMinutes(Number(value))}>
										{label}
									</button>
								))}
							</div>
						</div>

						<div className="sell-total">
							<div>
								<span>Valeur de départ cumulée</span>
								<small>{selectedGroup && startingPrice ? `${startingPrice} C × ${quantity}` : "Renseignez un prix pour afficher le total."}</small>
							</div>
							<strong>{totalStartingPrice !== null ? `${totalStartingPrice.toLocaleString("fr-FR")} C` : "—"}</strong>
						</div>

						{create.isError && (
							<p className="form-error" role="alert">
								{create.error.message}
							</p>
						)}

						<Button className="sell-submit" disabled={create.isPending || !selectedGroup || !startingPrice}>
							<Gavel size={17} />
							{create.isPending ? "Mise en vente…" : `Mettre ${quantity} carte${quantity > 1 ? "s" : ""} en vente`}
						</Button>
					</aside>
				</form>
			</Modal>
			<Modal open={Boolean(selected)} onClose={() => setSelected(null)} {...(selected ? { title: `Enchérir sur ${selected.cardInstance.definition.article.title}` } : {})}>
				{selected && (
					<form
						className="stack-form"
						onSubmit={(event: FormEvent<HTMLFormElement>) => {
							event.preventDefault();
							bid.mutate(String(new FormData(event.currentTarget).get("amount")));
						}}>
						<p>
							Offre actuelle : <b>{selected.currentPrice} C</b>. Minimum : <b>{minimum.toString()} C</b>.
						</p>
						<label>
							Votre offre
							<input name="amount" type="number" min={minimum.toString()} step="1" defaultValue={minimum.toString()} required />
						</label>
						<p className="muted">Le montant est bloqué jusqu’à la fin de l’enchère ou une surenchère.</p>
						{bid.isError && (
							<p className="form-error" role="alert">
								{bid.error.message}
							</p>
						)}
						<Button disabled={bid.isPending}>Confirmer l’offre</Button>
					</form>
				)}
			</Modal>
			<Modal open={Boolean(detailCard)} onClose={() => setDetailCard(null)} className="card-detail-modal market-card-detail-modal" hideTitle {...(detailCard ? { title: detailCard.article.title } : {})}>
				{detailCard && (
					<div className="card-detail player-card-detail">
						<div className="card-detail-art">
							<WikiCard card={detailCard} />
							<div className="card-detail-badges">
								<span className={`rarity-token rarity-${detailCard.rarity.toLowerCase().replaceAll("_", "-")}`}>{detailCard.rarity.replaceAll("_", " ")}</span>
								<span>Carte proposée aux enchères</span>
							</div>
						</div>
						<div className="card-detail-copy player-card-copy">
							<div className="card-detail-intro">
								<span className="eyebrow">FICHE CARTE</span>
								<h3>{detailCard.article.title}</h3>
								<p>{detailCard.article.description || "Cette carte est liée à un article Wikipédia en français."}</p>
							</div>
							<div className="card-player-stats" aria-label="Statistiques de la carte">
								<div className="stat-attack"><Sword size={17} /><small>Attaque</small><strong>{detailCard.attack.toLocaleString("fr-FR")}</strong><span>ATK</span></div>
								<div className="stat-defense"><ShieldCheck size={17} /><small>Défense</small><strong>{detailCard.defense.toLocaleString("fr-FR")}</strong><span>DEF</span></div>
								<div className="stat-power"><Sparkles size={17} /><small>Puissance</small><strong>{detailCard.power.toLocaleString("fr-FR")}</strong><span>PWR</span></div>
								<div className="stat-value"><Coins size={17} /><small>Cote actuelle</small><strong>{Number(detailCard.marketValue).toLocaleString("fr-FR")}</strong><span>CR</span></div>
							</div>
							<section className="card-detail-section card-description-section">
								<div className="card-detail-section-title"><Info size={16} /><div><span className="eyebrow">DESCRIPTION</span><h4>À propos de cette carte</h4></div></div>
								<p>{detailCard.article.description || "Le résumé encyclopédique n’est pas disponible pour cette carte."}</p>
								<div className="card-facts">
									<span><TrendingUp size={14} /><b>{Math.round(detailCard.article.avgDailyViews365d).toLocaleString("fr-FR")}</b> vues/jour sur 1 an</span>
									<span><Coins size={14} /><b>{Number(detailCard.baseValue).toLocaleString("fr-FR")}</b> valeur de base</span>
								</div>
							</section>
							<section className="card-detail-section card-rights-section">
								<div className="card-detail-section-title"><BookOpen size={16} /><div><span className="eyebrow">SOURCE</span><h4>Provenance & droits</h4></div></div>
								<div className="card-source-links">
									<a href={detailCard.article.url} target="_blank" rel="noreferrer"><BookOpen size={15} /> Article Wikipédia <ExternalLink size={13} /></a>
									{(detailCard.imageOverrideUrl ?? detailCard.article.imageUrl) && <a href={detailCard.imageOverrideUrl ?? detailCard.article.imageUrl ?? "#"} target="_blank" rel="noreferrer"><ImageIcon size={15} /> Source de l’image <ExternalLink size={13} /></a>}
								</div>
							</section>
						</div>
					</div>
				)}
			</Modal>
		</div>
	);
}
