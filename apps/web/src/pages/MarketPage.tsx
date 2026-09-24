import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, Clock3, Coins, Gavel, Minus, Plus, ShoppingBag } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { api, idempotencyKey } from "../lib/api";
import type { CardDefinition } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
import { Badge, Button, Modal, Panel } from "../components/ui";
import { playTone } from "../stores/audio";

interface Auction {
	id: string;
	currentPrice: string;
	minimumIncrement: string;
	endsAt: string;
	seller: { username: string };
	cardInstance: { definition: CardDefinition };
	_count: { bids: number };
}
interface SellableGroup {
	definition: CardDefinition;
	count: number;
	instances: Array<{ id: string; serialNumber: string }>;
}
function remaining(end: string) {
	const ms = new Date(end).getTime() - Date.now();
	if (ms <= 0) return "Terminé";
	const h = Math.floor(ms / 3_600_000);
	const m = Math.floor((ms % 3_600_000) / 60_000);
	return h ? `${h}h ${m}m` : `${m} min`;
}

export function MarketPage() {
	const qc = useQueryClient();
	const [sellOpen, setSellOpen] = useState(false);
	const [selected, setSelected] = useState<Auction | null>(null);
	const [selectedDefinitionId, setSelectedDefinitionId] = useState<string | null>(null);
	const [quantity, setQuantity] = useState(1);
	const [startingPrice, setStartingPrice] = useState("");
	const [durationMinutes, setDurationMinutes] = useState(1440);
	const [page, setPage] = useState(1);
	const [cardPage, setCardPage] = useState(1);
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
			<div className="market-grid">
				{query.data?.items.map((auction) => (
					<Panel className="auction-card" key={auction.id}>
						<WikiCard card={auction.cardInstance.definition} compact />
						<div className="auction-meta">
							<div>
								<small>Enchère actuelle</small>
								<strong>
									<Coins size={16} />
									{auction.currentPrice} C
								</strong>
							</div>
							<Badge>
								<Clock3 size={13} />
								{remaining(auction.endsAt)}
							</Badge>
						</div>
						<div className="auction-bottom">
							<span>par @{auction.seller.username}</span>
							<span>
								{auction._count.bids} offre{auction._count.bids > 1 ? "s" : ""}
							</span>
						</div>
						<Button className="auction-bid" disabled={auction.seller.username === me.data?.username} onClick={() => setSelected(auction)}>
							{auction.seller.username === me.data?.username ? "Votre vente" : "Enchérir"}
						</Button>
					</Panel>
				))}
			</div>
			{query.data?.items.length === 0 && (
				<Panel>
					<p className="muted">Aucune enchère active. Vous pouvez ouvrir le marché avec une de vos cartes.</p>
				</Panel>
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
		</div>
	);
}
