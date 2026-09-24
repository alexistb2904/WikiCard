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
					<div className="sell-card-step">
						<div className="sell-step-heading">
							<div>
								<span>1</span>
								<div>
									<b>Choisissez une carte</b>
									<small>Vos exemplaires disponibles sont regroupés.</small>
								</div>
							</div>
							<strong>{sellable.data?.total ?? 0} types</strong>
						</div>
						{sellable.isPending && <p className="muted">Chargement de votre collection…</p>}
						<div className="sell-picker-grid">
							{sellable.data?.items.map((group) => {
								const active = selectedDefinitionId === group.definition.id;
								return (
									<div
										key={group.definition.id}
										className={`sell-card-choice ${active ? "selected" : ""}`}
										role="button"
										tabIndex={0}
										onKeyDown={(event) => {
											if (event.key !== "Enter" && event.key !== " ") return;
											event.preventDefault();
											setSelectedDefinitionId(group.definition.id);
											setQuantity(1);
										}}
										onClick={() => {
											setSelectedDefinitionId(group.definition.id);
											setQuantity(1);
										}}>
										<WikiCard card={group.definition} compact />
										<div className="sell-choice-meta">
											<span>
												{group.count} disponible{group.count > 1 ? "s" : ""}
											</span>
											{active && (
												<b>
													<Check size={14} /> Sélectionnée
												</b>
											)}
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
							<div className="admin-pagination">
								<button
									type="button"
									disabled={cardPage === 1}
									onClick={() => {
										setCardPage((value) => value - 1);
										setSelectedDefinitionId(null);
										setQuantity(1);
									}}>
									Précédent
								</button>
								<span>
									Page {cardPage}/{sellable.data?.pages}
								</span>
								<button
									type="button"
									disabled={cardPage >= (sellable.data?.pages ?? 0)}
									onClick={() => {
										setCardPage((value) => value + 1);
										setSelectedDefinitionId(null);
										setQuantity(1);
									}}>
									Suivant
								</button>
							</div>
						)}
					</div>

					<div className={`sell-card-config ${selectedGroup ? "ready" : ""}`}>
						<div className="sell-step-heading">
							<div>
								<span>2</span>
								<div>
									<b>Quantité et enchère</b>
									<small>{selectedGroup ? selectedGroup.definition.article.title : "Sélectionnez d’abord une carte."}</small>
								</div>
							</div>
						</div>
						<div className="sell-quantity">
							<label>Nombre d’exemplaires</label>
							<div>
								<button type="button" disabled={!selectedGroup || quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))}>
									<Minus size={16} />
								</button>
								<strong>{selectedGroup ? quantity : "-"}</strong>
								<button type="button" disabled={!selectedGroup || quantity >= quantityMax} onClick={() => setQuantity((value) => Math.min(quantityMax, value + 1))}>
									<Plus size={16} />
								</button>
							</div>
							<small>{selectedGroup ? `Maximum ${quantityMax} à la fois · ${selectedGroup.count} possédé(s)` : "-"}</small>
						</div>
						<label>
							Prix de départ par carte
							<div className="input-with-icon">
								<Coins size={16} />
								<input name="price" type="number" min="1" step="1" required disabled={!selectedGroup} />
							</div>
						</label>
						<label>
							Durée
							<select name="duration" defaultValue="1440" disabled={!selectedGroup}>
								<option value="60">1 heure</option>
								<option value="360">6 heures</option>
								<option value="1440">24 heures</option>
								<option value="10080">7 jours</option>
							</select>
						</label>
						{create.isError && (
							<p className="form-error" role="alert">
								{create.error.message}
							</p>
						)}
						<Button disabled={create.isPending || !selectedGroup}>
							<Gavel size={16} />
							{create.isPending ? "Mise en vente…" : `Mettre ${quantity} carte${quantity > 1 ? "s" : ""} en vente`}
						</Button>
					</div>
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
