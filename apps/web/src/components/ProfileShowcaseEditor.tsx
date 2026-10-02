import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Check, Search, Sparkles, Star, X } from "lucide-react";
import { api } from "../lib/api";
import type { CardDefinition, CardInstance } from "../lib/types";
import { WikiCard } from "./WikiCard";
import { CardDetailModal } from "./CardDetailModal";
import { Button, Panel } from "./ui";

type ShowcaseSlot = { id: string; slot: number; cardInstance: CardInstance };
type CollectionPage = { items: CardInstance[]; total: number; pages: number };
type RarityFilter = "ALL" | "BASIC" | "COMMON" | "ULTRA_COMMON" | "RARE" | "ULTRA_RARE" | "LEGENDARY" | "MYTHIC";

const rarityOptions: Array<{ value: RarityFilter; label: string }> = [
	{ value: "ALL", label: "Toutes les raretés" },
	{ value: "BASIC", label: "Basic" },
	{ value: "COMMON", label: "Commune" },
	{ value: "ULTRA_COMMON", label: "Ultra commune" },
	{ value: "RARE", label: "Rare" },
	{ value: "ULTRA_RARE", label: "Ultra rare" },
	{ value: "LEGENDARY", label: "Légendaire" },
	{ value: "MYTHIC", label: "Mythique" },
];

export function ProfileShowcaseEditor() {
	const qc = useQueryClient();
	const [editing, setEditing] = useState(false);
	const [page, setPage] = useState(1);
	const [search, setSearch] = useState("");
	const [debouncedSearch, setDebouncedSearch] = useState("");
	const [rarity, setRarity] = useState<RarityFilter>("ALL");
	const [selected, setSelected] = useState<CardInstance[]>([]);
	const [feedback, setFeedback] = useState("");
	const [error, setError] = useState("");
	const [saving, setSaving] = useState(false);
	const [detailCard, setDetailCard] = useState<CardDefinition | null>(null);
	const showcase = useQuery({ queryKey: ["showcase"], queryFn: () => api<ShowcaseSlot[]>("/showcase") });
	const collection = useQuery({
		queryKey: ["showcase", "collection", page, rarity, debouncedSearch],
		queryFn: () => {
			const params = new URLSearchParams({ page: String(page), limit: "24" });
			if (rarity !== "ALL") params.set("rarity", rarity);
			if (debouncedSearch) params.set("q", debouncedSearch);
			return api<CollectionPage>(`/collection/instances?${params.toString()}`);
		},
		enabled: editing,
	});

	useEffect(() => {
		const timer = window.setTimeout(() => {
			setPage(1);
			setDebouncedSearch(search.trim());
		}, 250);
		return () => window.clearTimeout(timer);
	}, [search]);

	useEffect(() => {
		if (!editing) return;
		setPage(1);
	}, [editing, rarity]);

	useEffect(() => {
		if (!editing) return;
		setSelected([...(showcase.data ?? [])].sort((a, b) => a.slot - b.slot).map((slot) => slot.cardInstance));
	}, [editing, showcase.data]);

	const selectedIds = useMemo(() => new Set(selected.map((card) => card.id)), [selected]);

	function toggle(card: CardInstance) {
		setSelected((current) => {
			if (current.some((item) => item.id === card.id)) return current.filter((item) => item.id !== card.id);
			if (current.length >= 5) return current;
			return [...current, card];
		});
	}

	function move(index: number, direction: -1 | 1) {
		setSelected((current) => {
			const target = index + direction;
			if (target < 0 || target >= current.length) return current;
			const next = [...current];
			[next[index], next[target]] = [next[target]!, next[index]!];
			return next;
		});
	}

	async function save() {
		setSaving(true);
		setError("");
		setFeedback("");
		try {
			await api("/showcase", { method: "PATCH", body: JSON.stringify({ cardInstanceIds: selected.map((card) => card.id) }) });
			await qc.invalidateQueries({ queryKey: ["showcase"] });
			setFeedback("Votre vitrine publique a été mise à jour.");
			setEditing(false);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Impossible d’enregistrer la vitrine.");
		} finally {
			setSaving(false);
		}
	}

	return (
		<Panel className="profile-showcase-editor">
			<header>
				<div className="profile-showcase-heading">
					<span className="profile-showcase-icon">
						<Star size={20} />
					</span>
					<div>
						<span className="eyebrow">VITRINE PUBLIQUE</span>
						<h2>Vos 5 cartes en vedette</h2>
						<p>Choisissez jusqu’à cinq cartes et leur ordre d’affichage sur votre profil vu par vos amis.</p>
					</div>
				</div>
				{!editing && <Button onClick={() => setEditing(true)}>Modifier la vitrine</Button>}
			</header>

			{feedback && (
				<p className="social-feedback" role="status">
					{feedback}
				</p>
			)}
			{error && (
				<p className="social-feedback error" role="alert">
					{error}
				</p>
			)}

			{!editing ? (
				<div className="profile-showcase-preview">
					{showcase.data?.map((slot) => (
						<div className="showcase-card" key={slot.id}>
							<span>#{slot.slot + 1}</span>
							<WikiCard card={slot.cardInstance.definition} compact onClick={() => setDetailCard(slot.cardInstance.definition)} />
						</div>
					))}
					{Array.from({ length: Math.max(0, 5 - (showcase.data?.length ?? 0)) }).map((_, index) => (
						<div className="showcase-placeholder" key={index}>
							<Sparkles size={23} />
							<span>Emplacement libre</span>
						</div>
					))}
				</div>
			) : (
				<div className="showcase-edit-layout">
					<section className="showcase-order">
						<div className="showcase-order-head">
							<div>
								<b>Ordre de la vitrine</b>
								<small>{selected.length}/5 cartes</small>
							</div>
						</div>
						{selected.length ? (
							selected.map((card, index) => (
								<article key={card.id} className="showcase-order-card">
									<strong>{index + 1}</strong>
									<span className="showcase-order-art">
										{(card.definition.imageOverrideUrl ?? card.definition.article.imageUrl) ? (
											<img src={card.definition.imageOverrideUrl ?? card.definition.article.imageUrl ?? ""} alt="" />
										) : (
											<Sparkles size={18} />
										)}
									</span>
									<div>
										<b>{card.definition.article.title}</b>
										<small>
											{card.definition.rarity.replaceAll("_", " ")} · #{card.serialNumber}
										</small>
									</div>
									<span className="showcase-order-actions">
										<button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Monter">
											<ArrowUp size={15} />
										</button>
										<button type="button" disabled={index === selected.length - 1} onClick={() => move(index, 1)} aria-label="Descendre">
											<ArrowDown size={15} />
										</button>
										<button type="button" onClick={() => toggle(card)} aria-label="Retirer">
											<X size={15} />
										</button>
									</span>
								</article>
							))
						) : (
							<div className="showcase-order-empty">Sélectionnez des cartes dans votre collection.</div>
						)}
					</section>

					<section className="showcase-library">
						<div className="showcase-order-head">
							<div>
								<b>Votre collection</b>
								<small>
									{collection.data?.total ?? 0} carte{(collection.data?.total ?? 0) > 1 ? "s" : ""} · page {page}/{collection.data?.pages || 1}
								</small>
							</div>
							<div className="showcase-page-actions">
								<button type="button" disabled={page <= 1 || collection.isFetching} onClick={() => setPage((value) => value - 1)}>
									Préc.
								</button>
								<button type="button" disabled={page >= (collection.data?.pages ?? 1) || collection.isFetching} onClick={() => setPage((value) => value + 1)}>
									Suiv.
								</button>
							</div>
						</div>
						<div className="showcase-library-toolbar">
							<select value={rarity} onChange={(event) => setRarity(event.currentTarget.value as RarityFilter)} aria-label="Filtrer la vitrine par rareté">
								{rarityOptions.map((option) => (
									<option key={option.value} value={option.value}>
										{option.label}
									</option>
								))}
							</select>
							<label className="showcase-search">
								<Search size={15} aria-hidden="true" />
								<input
									type="search"
									value={search}
									onChange={(event) => setSearch(event.currentTarget.value)}
									placeholder="Rechercher une carte…"
									maxLength={120}
									aria-label="Rechercher une carte dans votre collection"
								/>
							</label>
						</div>
						<div className="showcase-library-grid">
							{collection.data?.items.map((card) => {
								const isSelected = selectedIds.has(card.id);
								return (
									<button
										type="button"
										key={card.id}
										className={isSelected ? "selected" : ""}
										disabled={!isSelected && selected.length >= 5}
										onClick={() => toggle(card)}>
										<span>
											{(card.definition.imageOverrideUrl ?? card.definition.article.imageUrl) ? (
												<img src={card.definition.imageOverrideUrl ?? card.definition.article.imageUrl ?? ""} alt="" />
											) : (
												<Sparkles size={20} />
											)}
										</span>
										<div>
											<b>{card.definition.article.title}</b>
											<small>#{card.serialNumber}</small>
										</div>
										<i>{isSelected && <Check size={14} />}</i>
									</button>
								);
							})}
							{!collection.isFetching && collection.data?.items.length === 0 && (
								<div className="showcase-library-empty">Aucune carte ne correspond à ces filtres.</div>
							)}
						</div>
					</section>

					<div className="showcase-edit-actions">
						<button type="button" disabled={saving} onClick={() => setEditing(false)}>
							Annuler
						</button>
						<Button disabled={saving} onClick={() => void save()}>
							{saving ? "Enregistrement…" : "Enregistrer la vitrine"}
						</Button>
					</div>
				</div>
			)}
			<CardDetailModal card={detailCard} onClose={() => setDetailCard(null)} contextLabel="Votre vitrine" />
		</Panel>
	);
}
