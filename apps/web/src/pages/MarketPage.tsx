import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock3, Coins, Gavel, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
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
interface AvailableCard {
	id: string;
	serialNumber: string;
	definition: { article: { title: string }; rarity: string };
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
	const [page, setPage] = useState(1);
	const [cardPage, setCardPage] = useState(1);
	const me = useQuery({ queryKey: ["me"], queryFn: () => api<{ username: string }>("/me"), staleTime: 60_000 });
	const query = useQuery({
		queryKey: ["market", page],
		queryFn: () => api<{ items: Auction[]; pages: number; total: number }>(`/market?page=${page}&limit=24`),
		refetchInterval: 15_000,
	});
	const cards = useQuery({
		queryKey: ["sellable-cards", cardPage],
		queryFn: () => api<{ items: AvailableCard[]; pages: number; total: number }>(`/collection/instances?usable=true&page=${cardPage}&limit=50`),
		enabled: sellOpen,
	});
	const create = useMutation({
		mutationFn: (form: FormData) =>
			api("/market/auctions", {
				method: "POST",
				body: JSON.stringify({ cardInstanceId: form.get("card"), startingPrice: String(form.get("price")), durationMinutes: Number(form.get("duration")) }),
			}),
		onSuccess: async () => {
			playTone("success");
			setSellOpen(false);
			await qc.invalidateQueries({ queryKey: ["market"] });
			await qc.invalidateQueries({ queryKey: ["sellable-cards"] });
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
	return (
		<div className="page market-page">
			<header className="page-header">
				<div>
					<span className="eyebrow">HÔTEL DES VENTES</span>
					<h1>Marché</h1>
					<p>Proposez vos cartes et enchérissez. Les crédits des offres sont réservés, puis restitués si vous êtes surenchéri.</p>
				</div>
				<Button
					onClick={() => {
						setCardPage(1);
						setSellOpen(true);
					}}>
					<Plus size={17} />
					Vendre une carte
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
					<p className="muted">Aucune enchère active pour le moment. Proposez la première carte.</p>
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
			<Modal open={sellOpen} onClose={() => setSellOpen(false)} title="Vendre une carte">
				<form
					className="stack-form"
					onSubmit={(event: FormEvent<HTMLFormElement>) => {
						event.preventDefault();
						create.mutate(new FormData(event.currentTarget));
					}}>
					<label>
						Carte disponible
						<select name="card" required>
							{cards.data?.items.map((card) => (
								<option key={card.id} value={card.id}>
									{card.definition.article.title} · {card.definition.rarity.replaceAll("_", " ")} · n°{card.serialNumber}
								</option>
							))}
						</select>
					</label>
					{cards.isPending && <p className="muted">Chargement de vos cartes…</p>}
					{cards.data?.items.length === 0 && <p className="muted">Aucune carte disponible à vendre.</p>}
					{(cards.data?.pages ?? 0) > 1 && (
						<div className="admin-pagination">
							<button type="button" disabled={cardPage === 1} onClick={() => setCardPage(cardPage - 1)}>
								Précédent
							</button>
							<span>
								Page {cardPage}/{cards.data?.pages}
							</span>
							<button type="button" disabled={cardPage >= (cards.data?.pages ?? 0)} onClick={() => setCardPage(cardPage + 1)}>
								Suivant
							</button>
						</div>
					)}
					<label>
						Prix de départ en crédits
						<input name="price" type="number" min="1" step="1" required />
					</label>
					<label>
						Durée
						<select name="duration" defaultValue="1440">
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
					<Button disabled={create.isPending || !cards.data?.items.length}>Mettre en vente</Button>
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
