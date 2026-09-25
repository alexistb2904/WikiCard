import { useQuery } from "@tanstack/react-query";
import { BookOpen, ChevronLeft, ChevronRight, Grid3X3, List, Search, Sparkles, WifiOff } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { API_URL, api } from "../lib/api";
import { cacheCollectionForOffline } from "../lib/pwa";
import type { CardDefinition, Rarity } from "../lib/types";
import { playTone } from "../stores/audio";
import { WikiCard } from "../components/WikiCard";
import { CardDetailModal } from "../components/CardDetailModal";
import { Panel, Tabs } from "../components/ui";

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
	const [view, setView] = useState("grid");
	const [selected, setSelected] = useState<CardDefinition | null>(null);
	const [online, setOnline] = useState(() => navigator.onLine);
	const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api<{ id: string }>("/me"), staleTime: 60_000 });
	const libraryRarityCountsQuery = useQuery({
		queryKey: ["library-rarity-counts"],
		enabled: library,
		staleTime: 60_000,
		queryFn: async () => {
			const entries = await Promise.all(
				rarityValues.map(async (item) => {
					const search = new URLSearchParams({ rarity: item, page: "1", limit: "1" });
					const result = await api<{ items: CardDefinition[]; total: number; pages: number }>(`/cards?${search.toString()}`);
					return [item, result.total] as const;
				}),
			);
			return Object.fromEntries(entries) as Record<Rarity, number>;
		},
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
				page: String(page),
				limit: "24",
			}).toString(),
		[debouncedQ, rarity, owned, library, sort, page]
	);

	const query = useQuery({
		queryKey: ["cards", params],
		queryFn: () => api<{ items: CardDefinition[]; total: number; pages: number }>(`/cards?${params}`),
		placeholderData: (prev) => prev,
		networkMode: library ? "online" : "always",
	});

	useEffect(() => {
		if (library || !online || !query.data || !me?.id) return;
		cacheCollectionForOffline(`${API_URL}/cards?${params}`, me.id);
	}, [library, me?.id, online, params, query.dataUpdatedAt]);

	const changeFilter = (callback: () => void) => {
		callback();
		setPage(1);
	};

	const openCard = (card: CardDefinition) => {
		playTone("cardFlip");
		setSelected(card);
	};

	return (
		<div className="page collection-page">
			<header className="page-header">
				<div>
					<span className="eyebrow">{library ? "CATALOGUE COMPLET" : "VOTRE ALBUM"}</span>
					<h1>{library ? "Librairie" : "Collection"}</h1>
					<p>
						{library ? "Découvrez toutes les cartes disponibles dans WikiCard." : "Les cartes que vous avez réellement découvertes."}{" "}
						<strong>{query.data?.total ?? "…"} cartes</strong>
					</p>
					{!library && !online && (
						<div className="collection-offline-status" role="status">
							<WifiOff size={15} /> Hors connexion · affichage de la version enregistrée
						</div>
					)}
				</div>
				<div className="header-spark">{library ? <BookOpen /> : <Sparkles />}</div>
			</header>


			{library && (
				<section className="library-rarity-overview" aria-label="Nombre de cartes par rareté">
					{rarityValues.map((item) => (
						<button
							key={item}
							type="button"
							data-rarity={item}
							className={rarity === item ? "active" : ""}
							aria-pressed={rarity === item}
							onClick={() => changeFilter(() => setRarity(rarity === item ? "ALL" : item))}
						>
							<span>{rarityNames[item]}</span>
							<strong>{libraryRarityCountsQuery.isPending ? "…" : formatNumber(libraryRarityCountsQuery.data?.[item] ?? 0)}</strong>
						</button>
					))}
				</section>
			)}

			<Panel className="collection-toolbar">
				<label className="search-box">
					<Search size={17} />
					<input value={q} onChange={(e) => changeFilter(() => setQ(e.target.value))} placeholder="Chercher un article…" />
				</label>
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
				<Tabs
					value={view}
					onChange={setView}
					items={[
						{
							value: "grid",
							label: (
								<>
									<Grid3X3 size={16} />
									<span className="sr-only">Grille</span>
								</>
							),
						},
						{
							value: "list",
							label: (
								<>
									<List size={16} />
									<span className="sr-only">Liste</span>
								</>
							),
						},
					]}
				/>
			</Panel>

			{query.isError && (
				<Panel>
					<p className="form-error" role="alert">
						{!library && !online ? "Aucune version hors ligne de cette vue n’est disponible. Ouvrez votre collection une fois connecté pour l’enregistrer." : query.error.message}
					</p>
				</Panel>
			)}

			<div className={view === "grid" ? "collection-grid" : "collection-list"}>
				{query.data?.items.map((card) =>
					view === "grid" ? (
						<div className="owned-card-wrap" key={card.id}>
							<WikiCard card={card} compact onClick={() => openCard(card)} />
							{(card._count?.instances ?? 0) > 0 ? (
								<span className="copy-count">×{card._count?.instances}</span>
							) : (
								library && <span className="copy-count unowned">À découvrir</span>
							)}
						</div>
					) : (
						<button className="collection-list-row" key={card.id} onClick={() => openCard(card)}>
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


			<CardDetailModal card={selected} onClose={() => setSelected(null)} ownedCount={selected?._count?.instances} />
		</div>
	);
}

export function LibraryPage() {
	return <CollectionPage library />;
}
