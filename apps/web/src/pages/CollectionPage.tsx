import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, BookOpen, CheckSquare2, ChevronLeft, ChevronRight, Coins, Grid3X3, List, Search, Trash2, WifiOff, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { API_URL, api, idempotencyKey } from "../lib/api";
import { cacheCollectionForOffline } from "../lib/pwa";
import type { CardDefinition, Rarity } from "../lib/types";
import { playTone } from "../stores/audio";
import { WikiCard } from "../components/WikiCard";
import { CardDetailModal } from "../components/CardDetailModal";
import { Button, Modal, Panel, Tabs } from "../components/ui";

const rarityValues: Rarity[] = ["BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"];
const rarities: Array<"ALL" | Rarity> = ["ALL", ...rarityValues];
const rarityNames: Record<Rarity, string> = {
	BASIC: "Basique",
	COMMON: "Commune",
	ULTRA_COMMON: "Ultra commune",
	RARE: "Rare",
	ULTRA_RARE: "Ultra rare",
	LEGENDARY: "Légendaire",
	MYTHIC: "Mythique",
};

type RecyclePreview = {
	cardInstanceId: string;
	cardDefinitionId: string;
	serialNumber: string;
	reward: string;
	stats: { attack: number; defense: number; power: number };
};

type RecycleTarget = {
	card: CardDefinition;
	preview: RecyclePreview;
	key: string;
};

type ServerSalePreview = {
	cardInstanceId: string;
	cardDefinitionId: string;
	serialNumber: string;
	marketValue: string;
	payout: string;
	payoutPercent: number;
};

type ServerSaleTarget = { card: CardDefinition; preview: ServerSalePreview; key: string };

function formatNumber(value: number | string) {
	const parsed = Number(value);
	return Number.isFinite(parsed) ? new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(parsed) : String(value);
}

export function CollectionPage({ library = false }: { library?: boolean }) {
	const [q, setQ] = useState("");
	const [debouncedQ, setDebouncedQ] = useState("");
	const [rarity, setRarity] = useState<"ALL" | Rarity>("ALL");
	const [owned, setOwned] = useState<"all" | "true" | "false">("all");
	const [page, setPage] = useState(1);
	const [sort, setSort] = useState("rarity");
	const [direction, setDirection] = useState<"asc" | "desc">("desc");
	const [view, setView] = useState("grid");
	const [selectionMode, setSelectionMode] = useState(false);
	const [bulkSelection, setBulkSelection] = useState<string[]>([]);
	const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
	const [bulkRecycleKey, setBulkRecycleKey] = useState(() => idempotencyKey());
	const [bulkSaleConfirmOpen, setBulkSaleConfirmOpen] = useState(false);
	const [bulkSaleKey, setBulkSaleKey] = useState(() => idempotencyKey());
	const [selected, setSelected] = useState<CardDefinition | null>(null);
	const [recycleTarget, setRecycleTarget] = useState<RecycleTarget | null>(null);
	const [recycleNotice, setRecycleNotice] = useState("");
	const [saleTarget, setSaleTarget] = useState<ServerSaleTarget | null>(null);
	const [saleNotice, setSaleNotice] = useState("");
	const [online, setOnline] = useState(() => navigator.onLine);
	const qc = useQueryClient();
	const serverSale = useQuery({
		queryKey: ["server-sale"],
		queryFn: () => api<{ enabled: boolean; payoutPercent: number }>("/collection/server-sale"),
		enabled: !library && online,
		staleTime: 60_000,
		refetchInterval: 60_000,
	});
	const prepareSale = useMutation({
		mutationFn: (card: CardDefinition) => api<ServerSalePreview>(`/collection/server-sale/preview/${card.id}`),
		onSuccess: (preview, card) => {
			setSelected(null);
			setSaleTarget({ card, preview, key: idempotencyKey() });
		},
	});
	const sellCard = useMutation({
		mutationFn: (target: ServerSaleTarget) =>
			api<{ payout: string; balance: string; replayed: boolean }>(`/collection/${target.preview.cardInstanceId}/server-sale`, {
				method: "POST",
				headers: { "idempotency-key": target.key },
				body: JSON.stringify({ expectedPayout: target.preview.payout, expectedMarketValue: target.preview.marketValue }),
			}),
		onSuccess: async (result, target) => {
			playTone("coin");
			setSaleNotice(`${target.card.article.title} vendue au serveur · +${formatNumber(result.payout)} C`);
			setSaleTarget(null);
			await Promise.all([qc.invalidateQueries({ queryKey: ["cards"] }), qc.invalidateQueries({ queryKey: ["me"] }), qc.invalidateQueries({ queryKey: ["market-sellable"] })]);
		},
		onError: () => {
			void qc.invalidateQueries({ queryKey: ["server-sale"] });
		},
	});
	const prepareRecycle = useMutation({
		mutationFn: (card: CardDefinition) => api<RecyclePreview>(`/collection/recycle-preview/${card.id}`),
		onSuccess: (preview, card) => {
			setSelected(null);
			setRecycleTarget({ card, preview, key: idempotencyKey() });
		},
	});

	const recycleCard = useMutation({
		mutationFn: (target: RecycleTarget) =>
			api<{ ok: boolean; reward: string; balance: string; replayed: boolean }>(`/collection/${target.preview.cardInstanceId}/recycle`, {
				method: "POST",
				headers: { "idempotency-key": target.key },
			}),
		onSuccess: async (result, target) => {
			playTone("coin");
			setRecycleNotice(`${target.card.article.title} recyclée · +${result.reward} C`);
			setRecycleTarget(null);
			await Promise.all([qc.invalidateQueries({ queryKey: ["cards"] }), qc.invalidateQueries({ queryKey: ["me"] }), qc.invalidateQueries({ queryKey: ["market-sellable"] })]);
		},
	});

	const bulkRecycle = useMutation({
		mutationFn: ({ definitionIds, key }: { definitionIds: string[]; key: string }) =>
			api<{ ok: boolean; recycledCount: number; skippedDefinitionIds: string[]; reward: string; balance: string; replayed: boolean }>("/collection/recycle/bulk", {
				method: "POST",
				headers: { "idempotency-key": key },
				body: JSON.stringify({ definitionIds }),
			}),
		onSuccess: async (result) => {
			playTone("coin");
			const skipped = result.skippedDefinitionIds.length ? ` · ${result.skippedDefinitionIds.length} ignorée(s)` : "";
			setRecycleNotice(`${result.recycledCount} carte(s) recyclée(s) · +${result.reward} C${skipped}`);
			setBulkConfirmOpen(false);
			setBulkSelection([]);
			setSelectionMode(false);
			setBulkRecycleKey(idempotencyKey());
			await Promise.all([qc.invalidateQueries({ queryKey: ["cards"] }), qc.invalidateQueries({ queryKey: ["me"] }), qc.invalidateQueries({ queryKey: ["market-sellable"] })]);
		},
	});

	const bulkServerSale = useMutation({
		mutationFn: ({ definitionIds, key }: { definitionIds: string[]; key: string }) =>
			api<{ ok: boolean; soldCount: number; skippedDefinitionIds: string[]; payout: string; balance: string; replayed: boolean }>("/collection/server-sale/bulk", {
				method: "POST",
				headers: { "idempotency-key": key },
				body: JSON.stringify({ definitionIds }),
			}),
		onSuccess: async (result) => {
			playTone("coin");
			const skipped = result.skippedDefinitionIds.length ? ` · ${result.skippedDefinitionIds.length} ignorée(s)` : "";
			setSaleNotice(`${result.soldCount} carte(s) vendue(s) au serveur · +${formatNumber(result.payout)} C${skipped}`);
			setBulkSaleConfirmOpen(false);
			setBulkSelection([]);
			setSelectionMode(false);
			setBulkSaleKey(idempotencyKey());
			await Promise.all([
				qc.invalidateQueries({ queryKey: ["cards"] }),
				qc.invalidateQueries({ queryKey: ["me"] }),
				qc.invalidateQueries({ queryKey: ["market-sellable"] }),
				qc.invalidateQueries({ queryKey: ["server-sale"] }),
			]);
		},
		onError: () => {
			void qc.invalidateQueries({ queryKey: ["server-sale"] });
		},
	});

	const librarySummaryQuery = useQuery({
		queryKey: ["library-summary"],
		enabled: library,
		staleTime: 5 * 60_000,
		gcTime: 30 * 60_000,
		refetchOnWindowFocus: false,
		queryFn: () => api<{ total: number; byRarity: Record<Rarity, number> }>("/cards/library-summary"),
	});

	useEffect(() => {
		const timer = window.setTimeout(() => setDebouncedQ(q.trim()), 250);
		return () => window.clearTimeout(timer);
	}, [q]);

	useEffect(() => {
		const syncNetworkState = () => setOnline(navigator.onLine);
		window.addEventListener("online", syncNetworkState);
		window.addEventListener("offline", syncNetworkState);
		return () => {
			window.removeEventListener("online", syncNetworkState);
			window.removeEventListener("offline", syncNetworkState);
		};
	}, []);

	const params = useMemo(
		() =>
			new URLSearchParams({
				...(debouncedQ ? { q: debouncedQ } : {}),
				...(rarity !== "ALL" ? { rarity } : {}),
				...(!library || owned !== "all" ? { owned: library ? owned : "true" } : {}),
				sort,
				direction,
				page: String(page),
				limit: "24",
			}).toString(),
		[debouncedQ, rarity, owned, library, sort, direction, page]
	);

	const query = useQuery({
		queryKey: ["cards", params],
		queryFn: () => api<{ items: CardDefinition[]; total: number; pages: number; viewerId: string }>(`/cards?${params}`),
		placeholderData: (prev) => prev,
		staleTime: 30_000,
		gcTime: 10 * 60_000,
		refetchOnWindowFocus: false,
		networkMode: library ? "online" : "always",
	});

	useEffect(() => {
		if (library || !online || !query.data?.viewerId) return;
		cacheCollectionForOffline(`${API_URL}/cards?${params}`, query.data.viewerId, query.data);
	}, [library, online, params, query.dataUpdatedAt]);

	const libraryHeaderTotal =
		debouncedQ || owned !== "all"
			? query.data?.total
			: rarity === "ALL"
				? (librarySummaryQuery.data?.total ?? query.data?.total)
				: (librarySummaryQuery.data?.byRarity[rarity] ?? query.data?.total);

	const changeFilter = (callback: () => void) => {
		callback();
		setPage(1);
	};

	const openCard = (card: CardDefinition) => {
		playTone("cardFlip");
		prepareSale.reset();
		setSelected(card);
	};

	const toggleBulkCard = (card: CardDefinition) => {
		if (library || !online || (card._count?.instances ?? 0) <= 0) return;
		setBulkSelection((current) => {
			if (current.includes(card.id)) return current.filter((id) => id !== card.id);
			if (current.length >= 50) {
				playTone("error");
				return current;
			}
			playTone("cardFlip");
			return [...current, card.id];
		});
	};

	const togglePageSelection = () => {
		const visibleIds = (query.data?.items ?? []).filter((card) => (card._count?.instances ?? 0) > 0).map((card) => card.id);
		const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => bulkSelection.includes(id));
		setBulkSelection((current) => {
			if (allVisibleSelected) return current.filter((id) => !visibleIds.includes(id));
			return [...new Set([...current, ...visibleIds])].slice(0, 50);
		});
	};

	return (
		<div className="page collection-page">
			<header className="page-header">
				<div>
					<span className="eyebrow">{library ? "CATALOGUE COMPLET" : "VOTRE ALBUM"}</span>
					<h1>{library ? "Librairie" : "Collection"}</h1>
					<p>
						{library ? "Découvrez toutes les cartes disponibles dans WikiCard." : "Les cartes que vous avez réellement découvertes."}{" "}
						<strong>{formatNumber(library ? (libraryHeaderTotal ?? "…") : (query.data?.total ?? "…"))} cartes</strong>
					</p>
					{!library && !online && (
						<div className="collection-offline-status" role="status">
							<WifiOff size={15} /> Hors connexion · affichage de la version enregistrée
						</div>
					)}
				</div>
				{library && (
					<div className="header-spark">
						<BookOpen />
					</div>
				)}
			</header>
			{!library && online && serverSale.data && (
				<Panel className={`collection-sale-intro${serverSale.data.enabled ? "" : " is-disabled"}`}>
					<strong>{serverSale.data.enabled ? "Vente au serveur temporaire" : "Vente au serveur indisponible"}</strong>
					<p>
						{serverSale.data.enabled
							? "La vente au serveur est activée temporairement afin de lancer l’économie de WikiCard. Elle restera disponible tant que cela sera jugé nécessaire, selon le nombre de joueurs et l’activité du marché."
							: "Le dispositif temporaire de vente au serveur est actuellement désactivé."}
					</p>
				</Panel>
			)}

			{library && (
				<section className="library-rarity-overview" aria-label="Nombre de cartes par rareté">
					{rarityValues.map((item) => (
						<button
							key={item}
							type="button"
							data-rarity={item}
							className={rarity === item ? "active" : ""}
							aria-pressed={rarity === item}
							onClick={() => changeFilter(() => setRarity(rarity === item ? "ALL" : item))}>
							<span>{rarityNames[item]}</span>
							<strong>{librarySummaryQuery.isPending ? "…" : formatNumber(librarySummaryQuery.data?.byRarity[item] ?? 0)}</strong>
						</button>
					))}
				</section>
			)}

			{recycleNotice && (
				<div className="collection-recycle-notice" role="status">
					<Trash2 size={15} /> {recycleNotice}
				</div>
			)}
			{saleNotice && (
				<div className="collection-recycle-notice" role="status">
					<Coins size={15} /> {saleNotice}
				</div>
			)}
			{prepareSale.isError && (
				<p className="form-error" role="alert">
					{prepareSale.error.message}
				</p>
			)}

			<Panel className="collection-toolbar">
				<div className="search-box collection-search">
					<Search size={15} aria-hidden="true" />
					<input
						aria-label="Chercher un article dans la collection"
						value={q}
						onChange={(e) => changeFilter(() => setQ(e.target.value))}
						placeholder="Chercher un article…"
					/>
					{q && (
						<button type="button" aria-label="Effacer la recherche" onClick={() => changeFilter(() => setQ(""))}>
							<X size={14} />
						</button>
					)}
				</div>
				<label className="catalog-select">
					<span>Rareté</span>
					<select value={rarity} onChange={(e) => changeFilter(() => setRarity(e.target.value as typeof rarity))}>
						{rarities.map((item) => (
							<option key={item} value={item}>
								{item === "ALL" ? "Toutes" : item.replaceAll("_", " ")}
							</option>
						))}
					</select>
				</label>
				{library && (
					<label className="catalog-select">
						<span>Collection</span>
						<select value={owned} onChange={(e) => changeFilter(() => setOwned(e.target.value as typeof owned))}>
							<option value="all">Toutes les cartes</option>
							<option value="true">Possédées</option>
							<option value="false">À découvrir</option>
						</select>
					</label>
				)}
				<label className="catalog-select">
					<span>Trier par</span>
					<select value={sort} onChange={(e) => changeFilter(() => setSort(e.target.value))}>
						<option value="rarity">Rareté</option>
						<option value="name">Nom</option>
						<option value="attack">Attaque</option>
						<option value="defense">Défense</option>
						<option value="value">Valeur</option>
					</select>
				</label>
				<button
					type="button"
					className="collection-sort-direction"
					aria-label={direction === "desc" ? "Passer au tri ascendant" : "Passer au tri descendant"}
					title={direction === "desc" ? "Tri descendant" : "Tri ascendant"}
					onClick={() => changeFilter(() => setDirection((current) => (current === "desc" ? "asc" : "desc")))}>
					{direction === "desc" ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
					<span>{direction === "desc" ? "Décroissant" : "Croissant"}</span>
				</button>
				<Tabs
					value={view}
					onChange={setView}
					items={[
						{
							value: "grid",
							label: (
								<>
									<Grid3X3 size={14} />
									<span className="sr-only">Grille</span>
								</>
							),
						},
						{
							value: "list",
							label: (
								<>
									<List size={14} />
									<span className="sr-only">Liste</span>
								</>
							),
						},
					]}
				/>
				{!library && online && (
					<button
						type="button"
						className={`collection-selection-toggle ${selectionMode ? "active" : ""}`}
						onClick={() => {
							setSelectionMode((current) => !current);
							setBulkSelection([]);
						}}>
						{selectionMode ? <X size={14} /> : <CheckSquare2 size={14} />}
						{selectionMode ? "Quitter" : "Sélection"}
					</button>
				)}
			</Panel>

			{selectionMode && !library && online && (
				<div className="collection-bulk-bar" role="region" aria-label="Actions de sélection">
					<div>
						<CheckSquare2 size={16} />
						<strong>
							{bulkSelection.length} sélectionnée{bulkSelection.length > 1 ? "s" : ""}
						</strong>
						<span>Une action sera appliquée à un exemplaire libre de chaque carte sélectionnée.</span>
					</div>
					<div>
						<button type="button" onClick={togglePageSelection}>
							Sélectionner la page
						</button>
						{serverSale.data?.enabled && (
							<Button
								disabled={!bulkSelection.length || bulkServerSale.isPending || bulkRecycle.isPending}
								onClick={() => {
									setBulkSaleKey(idempotencyKey());
									setBulkSaleConfirmOpen(true);
								}}>
								<Coins size={15} />
								Vendre au serveur {bulkSelection.length || ""}
							</Button>
						)}
						<Button
							disabled={!bulkSelection.length || bulkRecycle.isPending || bulkServerSale.isPending}
							onClick={() => {
								setBulkRecycleKey(idempotencyKey());
								setBulkConfirmOpen(true);
							}}>
							<Trash2 size={15} />
							Poubelle {bulkSelection.length || ""}
						</Button>
					</div>
				</div>
			)}

			{query.isError && (
				<Panel>
					<p className="form-error" role="alert">
						{!library && !online
							? "Aucune version hors ligne de cette vue n’est disponible. Ouvrez votre collection une fois connecté pour l’enregistrer."
							: query.error.message}
					</p>
				</Panel>
			)}

			<div className={view === "grid" ? "collection-grid" : "collection-list"}>
				{query.data?.items.map((card) =>
					view === "grid" ? (
						<div className={`owned-card-wrap ${selectionMode && bulkSelection.includes(card.id) ? "bulk-selected" : ""}`} key={card.id}>
							<WikiCard card={card} compact onClick={() => (selectionMode ? toggleBulkCard(card) : openCard(card))} />
							{selectionMode && (
								<button
									type="button"
									className="collection-card-selector"
									aria-pressed={bulkSelection.includes(card.id)}
									aria-label={`${bulkSelection.includes(card.id) ? "Retirer" : "Sélectionner"} ${card.article.title}`}
									onClick={() => toggleBulkCard(card)}>
									<CheckSquare2 size={15} />
								</button>
							)}
							{(card._count?.instances ?? 0) > 0 ? (
								<span className="copy-count">×{card._count?.instances}</span>
							) : (
								library && <span className="copy-count unowned">À découvrir</span>
							)}
						</div>
					) : (
						<button
							className={`collection-list-row ${selectionMode && bulkSelection.includes(card.id) ? "bulk-selected" : ""}`}
							key={card.id}
							onClick={() => (selectionMode ? toggleBulkCard(card) : openCard(card))}>
							{(card.imageOverrideUrl ?? card.article.imageUrl) ? (
								<img src={card.imageOverrideUrl ?? card.article.imageUrl ?? ""} alt="" />
							) : (
								<span className="collection-art-fallback">
									<BookOpen size={20} />
								</span>
							)}
							<div>
								<b>{card.article.title}</b>
								<small>{rarityNames[card.rarity]}</small>
								<small className="collection-card-description">{card.article.description || "Article Wikipédia français"}</small>
							</div>
							<span>ATK {card.attack}</span>
							<span>DEF {card.defense}</span>
							<strong>{card._count?.instances ? `×${card._count.instances}` : "À découvrir"}</strong>
						</button>
					)
				)}
			</div>

			{query.isFetching && <div className="loading-strip" />}
			{!query.isFetching && !query.isError && !query.data?.items.length && (
				<Panel className="collection-empty">
					{library ? "Aucune carte ne correspond à ces filtres." : "Votre collection est encore vide. Ouvrez un pack pour commencer."}
				</Panel>
			)}

			{(query.data?.pages ?? 0) > 1 && (
				<nav className="catalog-pagination" aria-label="Pages du catalogue">
					<button
						disabled={page === 1}
						onClick={() => {
							setPage(page - 1);
							window.scrollTo({ top: 0, behavior: "smooth" });
						}}>
						<ChevronLeft size={16} />
						Précédent
					</button>
					<span>
						Page {page} sur {query.data?.pages}
					</span>
					<button
						disabled={page >= (query.data?.pages ?? 0)}
						onClick={() => {
							setPage(page + 1);
							window.scrollTo({ top: 0, behavior: "smooth" });
						}}>
						Suivant
						<ChevronRight size={16} />
					</button>
				</nav>
			)}

			<Modal
				open={bulkConfirmOpen}
				onClose={() => {
					if (!bulkRecycle.isPending) setBulkConfirmOpen(false);
				}}
				title="Recycler la sélection">
				<div className="collection-recycle-confirm">
					<span className="opening-kicker">RECYCLAGE GROUPÉ</span>
					<h3>
						{bulkSelection.length} carte{bulkSelection.length > 1 ? "s" : ""} sélectionnée{bulkSelection.length > 1 ? "s" : ""}
					</h3>
					<p>WikiCard supprimera un exemplaire libre de chaque carte sélectionnée et créditera la récompense totale en une seule transaction.</p>
					<p className="pack-trash-warning">Les exemplaires utilisés dans un deck, une enchère ou un échange seront ignorés. Cette action est irréversible.</p>
					{bulkRecycle.isError && <p className="form-error">{bulkRecycle.error.message}</p>}
					<div className="collection-recycle-actions">
						<button type="button" className="summary-exit" disabled={bulkRecycle.isPending} onClick={() => setBulkConfirmOpen(false)}>
							Annuler
						</button>
						<Button disabled={!bulkSelection.length || bulkRecycle.isPending} onClick={() => bulkRecycle.mutate({ definitionIds: bulkSelection, key: bulkRecycleKey })}>
							<Trash2 size={16} />
							{bulkRecycle.isPending ? "Recyclage…" : "Recycler la sélection"}
						</Button>
					</div>
				</div>
			</Modal>

			<Modal
				open={bulkSaleConfirmOpen}
				className="server-sale-confirm-modal"
				onClose={() => {
					if (!bulkServerSale.isPending) setBulkSaleConfirmOpen(false);
				}}
				title="Vendre la sélection au serveur">
				<div className="collection-recycle-confirm collection-sale-confirm collection-bulk-sale-confirm">
					<span className="opening-kicker">VENTE GROUPÉE</span>
					<h3>
						{bulkSelection.length} carte{bulkSelection.length > 1 ? "s" : ""} sélectionnée{bulkSelection.length > 1 ? "s" : ""}
					</h3>
					<p>
						Le serveur achètera un exemplaire libre de chaque carte sélectionnée au taux actuel de{" "}
						<strong>{serverSale.data?.payoutPercent ?? "—"} %</strong> de la cote.
					</p>
					<p className="pack-trash-warning">
						Les exemplaires utilisés dans un deck, une enchère ou un échange seront ignorés. Le montant exact est calculé côté serveur au moment de la transaction.
					</p>
					{bulkServerSale.isError && (
						<p className="form-error" role="alert">
							{bulkServerSale.error.message}
						</p>
					)}
					<div className="collection-sale-modal-footer">
						<button type="button" className="summary-exit" disabled={bulkServerSale.isPending} onClick={() => setBulkSaleConfirmOpen(false)}>
							Annuler
						</button>
						<Button
							disabled={!bulkSelection.length || bulkServerSale.isPending || !serverSale.data?.enabled}
							onClick={() => bulkServerSale.mutate({ definitionIds: bulkSelection, key: bulkSaleKey })}>
							<Coins size={16} />
							{bulkServerSale.isPending ? "Vente…" : "Vendre la sélection"}
						</Button>
					</div>
				</div>
			</Modal>

			<CardDetailModal
				card={selected}
				onClose={() => {
					prepareRecycle.reset();
					prepareSale.reset();
					setSelected(null);
				}}
				actions={
					!library && selected && online ? (
						<div className="card-detail-recycle-wrap">
							{serverSale.data?.enabled && (
								<button
									type="button"
									className="card-detail-server-sale-action"
									disabled={prepareSale.isPending || prepareRecycle.isPending}
									onClick={() => {
										prepareSale.reset();
										prepareSale.mutate(selected);
									}}>
									<Coins size={16} /> {prepareSale.isPending ? "Calcul de l’offre…" : "Vendre au serveur"}
								</button>
							)}
							<button
								type="button"
								className="card-detail-recycle-action"
								disabled={prepareRecycle.isPending}
								onClick={() => {
									prepareRecycle.reset();
									prepareRecycle.mutate(selected);
								}}>
								<Trash2 size={15} />
								{prepareRecycle.isPending ? "Calcul…" : "Poubelle"}
							</button>
							{prepareRecycle.isError && <small className="form-error">{prepareRecycle.error.message}</small>}
							{prepareSale.isError && <small className="form-error">{prepareSale.error.message}</small>}
						</div>
					) : undefined
				}
			/>

			<Modal
				open={Boolean(recycleTarget)}
				onClose={() => {
					if (!recycleCard.isPending) {
						recycleCard.reset();
						setRecycleTarget(null);
					}
				}}
				title="Mettre à la poubelle">
				{recycleTarget && (
					<div className="collection-recycle-confirm">
						<span className="opening-kicker">RECYCLAGE</span>
						<h3>{recycleTarget.card.article.title}</h3>
						<p>
							L’exemplaire <strong>#{recycleTarget.preview.serialNumber}</strong> sera supprimé définitivement. La récompense est calculée à partir de ses
							statistiques ATK, DEF et PWR.
						</p>
						<div className="collection-recycle-preview">
							<span>ATK {formatNumber(recycleTarget.preview.stats.attack)}</span>
							<span>DEF {formatNumber(recycleTarget.preview.stats.defense)}</span>
							<span>PWR {formatNumber(recycleTarget.preview.stats.power)}</span>
							<strong>+{recycleTarget.preview.reward} C</strong>
						</div>
						<p className="pack-trash-warning">Cette action est irréversible.</p>
						{recycleCard.isError && <p className="form-error">{recycleCard.error.message}</p>}
						<div className="collection-recycle-actions">
							<button type="button" className="summary-exit" disabled={recycleCard.isPending} onClick={() => setRecycleTarget(null)}>
								Annuler
							</button>
							<Button disabled={recycleCard.isPending} onClick={() => recycleCard.mutate(recycleTarget)}>
								<Trash2 size={16} />
								{recycleCard.isPending ? "Recyclage…" : `Supprimer · +${recycleTarget.preview.reward} C`}
							</Button>
						</div>
					</div>
				)}
			</Modal>
			<Modal
				open={Boolean(saleTarget)}
				className="server-sale-confirm-modal"
				onClose={() => {
					if (!sellCard.isPending) {
						sellCard.reset();
						setSaleTarget(null);
					}
				}}
				title="Vendre au serveur">
				{saleTarget && (
					<div className="collection-recycle-confirm collection-sale-confirm">
						<span className="opening-kicker">OFFRE DU SERVEUR</span>
						<h3>{saleTarget.card.article.title}</h3>
						<p>
							L’exemplaire <strong>#{saleTarget.preview.serialNumber}</strong> quittera définitivement votre collection. Le serveur verse{" "}
							{saleTarget.preview.payoutPercent} % de la cote actuelle.
						</p>
						<div className="collection-sale-quote">
							<span>
								Cote <strong>{formatNumber(saleTarget.preview.marketValue)} C</strong>
							</span>
							<span>
								Décote <strong>−{100 - saleTarget.preview.payoutPercent} %</strong>
							</span>
							<span>
								Vous recevez <strong>+{formatNumber(saleTarget.preview.payout)} C</strong>
							</span>
						</div>
						<p className="pack-trash-warning">Cette vente est irréversible. Les cartes dans un deck, une enchère ou un échange ne peuvent pas être vendues.</p>
						{sellCard.isError && (
							<p className="form-error" role="alert">
								{sellCard.error.message}
							</p>
						)}
						<div className="collection-sale-modal-footer">
							<button type="button" className="summary-exit" disabled={sellCard.isPending} onClick={() => setSaleTarget(null)}>
								Annuler
							</button>
							<Button disabled={sellCard.isPending} onClick={() => sellCard.mutate(saleTarget)}>
								<Coins size={16} /> {sellCard.isPending ? "Vente…" : `Vendre · +${formatNumber(saleTarget.preview.payout)} C`}
							</Button>
						</div>
					</div>
				)}
			</Modal>
		</div>
	);
}

export function LibraryPage() {
	return <CollectionPage library />;
}
