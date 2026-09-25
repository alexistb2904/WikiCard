import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { BellRing, BookOpen, Check, ChevronLeft, ChevronRight, Eye, Layers3, Pencil, Plus, RotateCcw, Search, Shield, Swords, UserRoundSearch, Users, X, Zap } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { BACKGROUND_RESYNC_MS } from "../lib/realtime";
import { requestPushNotificationsFromGameplayAction } from "../lib/pwa";
import type { CardDefinition, Rarity } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
import { Button, Modal, Panel } from "../components/ui";
import { playTone } from "../stores/audio";

interface DeckSummary {
	id: string;
	name: string;
	active: boolean;
	cardCount: number;
	updatedAt: string;
}

interface AvailableCard {
	id: string;
	serialNumber: string;
	status?: string;
	definition: CardDefinition;
}

interface DeckCardEntry {
	id: string;
	slot: number;
	cardInstance: AvailableCard;
}

interface DeckDetail {
	id: string;
	name: string;
	active: boolean;
	cards: DeckCardEntry[];
}

interface CollectionPage {
	items: AvailableCard[];
	total: number;
	page: number;
	pages: number;
}

interface Battle {
	id: string;
	status: string;
	challengerId: string;
	opponentId: string;
	challenger: { username: string; avatarUrl?: string | null };
	opponent: { username: string; avatarUrl?: string | null };
	challengerScore: number;
	opponentScore: number;
}

interface FriendsResponse {
	friends: Array<{
		friendshipId: string;
		user: { id: string; username: string; avatarUrl?: string | null; level: number; wins: number; losses: number };
	}>;
}

type DeckSort = "recent" | "power" | "attack" | "defense" | "rarity" | "name";
type RarityFilter = Rarity | "ALL";

const RARITIES: Array<{ value: RarityFilter; label: string }> = [
	{ value: "ALL", label: "Toutes les raretés" },
	{ value: "BASIC", label: "Basique" },
	{ value: "COMMON", label: "Commun" },
	{ value: "ULTRA_COMMON", label: "Ultra commun" },
	{ value: "RARE", label: "Rare" },
	{ value: "ULTRA_RARE", label: "Ultra rare" },
	{ value: "LEGENDARY", label: "Légendaire" },
	{ value: "MYTHIC", label: "Mythique" },
];

const SORTS: Array<{ value: DeckSort; label: string }> = [
	{ value: "recent", label: "Plus récentes" },
	{ value: "power", label: "Puissance" },
	{ value: "attack", label: "Attaque" },
	{ value: "defense", label: "Défense" },
	{ value: "rarity", label: "Rareté" },
	{ value: "name", label: "Nom A → Z" },
];

export function BattlePage() {
	const qc = useQueryClient();
	const navigate = useNavigate();
	const [opponent, setOpponent] = useState("");
	const [friendOpponent, setFriendOpponent] = useState("");
	const [deck, setDeck] = useState("");
	const [buildOpen, setBuildOpen] = useState(false);
	const [inspectDeckId, setInspectDeckId] = useState<string | null>(null);
	const [editingDeckId, setEditingDeckId] = useState<string | null>(null);
	const [remove, setRemove] = useState<DeckSummary | null>(null);
	const [selectedCards, setSelectedCards] = useState<AvailableCard[]>([]);
	const [deckName, setDeckName] = useState("");
	const [cardSearch, setCardSearch] = useState("");
	const [debouncedSearch, setDebouncedSearch] = useState("");
	const [rarityFilter, setRarityFilter] = useState<RarityFilter>("ALL");
	const [sort, setSort] = useState<DeckSort>("recent");
	const [minPower, setMinPower] = useState("");
	const [debouncedMinPower, setDebouncedMinPower] = useState("");
	const [cardPage, setCardPage] = useState(1);

	const decks = useQuery({
		queryKey: ["decks"],
		queryFn: () => api<DeckSummary[]>("/decks"),
		staleTime: 15_000,
	});
	const battles = useQuery({
		queryKey: ["battles"],
		queryFn: () => api<Battle[]>("/battles"),
		refetchInterval: BACKGROUND_RESYNC_MS,
		refetchOnWindowFocus: true,
		staleTime: 15_000,
	});
	const me = useQuery({
		queryKey: ["me"],
		queryFn: () => api<{ id: string; username: string }>("/me"),
		staleTime: 60_000,
	});
	const friends = useQuery({
		queryKey: ["friends"],
		queryFn: () => api<FriendsResponse>("/friends"),
		staleTime: 30_000,
	});
	const inspectedDeck = useQuery({
		queryKey: ["deck", inspectDeckId],
		queryFn: () => api<DeckDetail>(`/decks/${inspectDeckId}`),
		enabled: Boolean(inspectDeckId),
		staleTime: 15_000,
	});

	useEffect(() => {
		if (!deck && decks.data?.length) setDeck(decks.data.find((item) => item.active)?.id ?? decks.data[0]?.id ?? "");
	}, [decks.data, deck]);

	useEffect(() => {
		const timer = window.setTimeout(() => {
			setDebouncedSearch(cardSearch.trim());
			setCardPage(1);
		}, 250);
		return () => window.clearTimeout(timer);
	}, [cardSearch]);

	useEffect(() => {
		const timer = window.setTimeout(() => {
			setDebouncedMinPower(minPower.trim());
			setCardPage(1);
		}, 250);
		return () => window.clearTimeout(timer);
	}, [minPower]);

	const cards = useQuery({
		queryKey: ["deck-inventory", editingDeckId ?? "new", debouncedSearch, rarityFilter, sort, debouncedMinPower, cardPage],
		queryFn: () => {
			const params = new URLSearchParams({
				usable: "true",
				page: String(cardPage),
				limit: "24",
				sort,
			});
			if (editingDeckId) params.set("deckId", editingDeckId);
			if (debouncedSearch) params.set("q", debouncedSearch);
			if (rarityFilter !== "ALL") params.set("rarity", rarityFilter);
			const parsedPower = Number(debouncedMinPower);
			if (debouncedMinPower && Number.isFinite(parsedPower) && parsedPower >= 0) params.set("minPower", String(Math.trunc(parsedPower)));
			return api<CollectionPage>(`/collection/instances?${params.toString()}`);
		},
		enabled: buildOpen,
		placeholderData: (previous) => previous,
		staleTime: 10_000,
	});

	const selectedIds = useMemo(() => new Set(selectedCards.map((card) => card.id)), [selectedCards]);

	const inspectedDeckStats = useMemo(
		() =>
			(inspectedDeck.data?.cards ?? []).reduce(
				(totals, entry) => ({
					power: totals.power + entry.cardInstance.definition.power,
					attack: totals.attack + entry.cardInstance.definition.attack,
					defense: totals.defense + entry.cardInstance.definition.defense,
				}),
				{ power: 0, attack: 0, defense: 0 }
			),
		[inspectedDeck.data]
	);
	const incomingInvitations = useMemo(
		() => (battles.data ?? []).filter((battle) => battle.status === "PENDING" && battle.opponentId === me.data?.id),
		[battles.data, me.data?.id]
	);
	const activeBattles = useMemo(() => (battles.data ?? []).filter((battle) => battle.status === "ACTIVE"), [battles.data]);
	const outgoingInvitations = useMemo(
		() => (battles.data ?? []).filter((battle) => battle.status === "PENDING" && battle.challengerId === me.data?.id),
		[battles.data, me.data?.id]
	);
	const selectedDeckStats = useMemo(
		() =>
			selectedCards.reduce(
				(totals, card) => ({
					power: totals.power + card.definition.power,
					attack: totals.attack + card.definition.attack,
					defense: totals.defense + card.definition.defense,
				}),
				{ power: 0, attack: 0, defense: 0 }
			),
		[selectedCards]
	);

	const challenge = useMutation({
		mutationFn: () => api("/battles", { method: "POST", body: JSON.stringify({ opponentUsername: friendOpponent || opponent.trim(), deckId: deck }) }),
		onSuccess: async () => {
			playTone("battle");
			setOpponent("");
			setFriendOpponent("");
			await qc.invalidateQueries({ queryKey: ["battles"] });
		},
	});

	const acceptInvitation = useMutation({
		mutationFn: ({ battleId, deckId }: { battleId: string; deckId: string }) =>
			api(`/battles/${battleId}/accept`, { method: "POST", body: JSON.stringify({ deckId }) }),
		onSuccess: async (_, input) => {
			playTone("battle");
			await qc.invalidateQueries({ queryKey: ["battles"] });
			await navigate({ to: "/battle/$id", params: { id: input.battleId } });
		},
	});

	const declineInvitation = useMutation({
		mutationFn: (battleId: string) => api(`/battles/${battleId}/decline`, { method: "POST", body: "{}" }),
		onSuccess: async () => {
			playTone("cardSlide");
			await qc.invalidateQueries({ queryKey: ["battles"] });
		},
	});

	const activate = useMutation({
		mutationFn: (id: string) => api(`/decks/${id}/active`, { method: "PATCH", body: "{}" }),
		onSuccess: async (_, id) => {
			playTone("success");
			setDeck(id);
			await qc.invalidateQueries({ queryKey: ["decks"] });
			if (inspectDeckId === id) await qc.invalidateQueries({ queryKey: ["deck", id] });
		},
	});

	const deleteDeck = useMutation({
		mutationFn: (id: string) => api(`/decks/${id}`, { method: "DELETE" }),
		onSuccess: async (_, id) => {
			if (deck === id) setDeck("");
			setRemove(null);
			setInspectDeckId(null);
			await Promise.all([qc.invalidateQueries({ queryKey: ["decks"] }), qc.invalidateQueries({ queryKey: ["deck-inventory"] })]);
		},
	});

	const saveDeck = useMutation({
		mutationFn: async () => {
			const cardInstanceIds = selectedCards.map((card) => card.id);
			if (editingDeckId) {
				return api<DeckDetail>(`/decks/${editingDeckId}`, {
					method: "PUT",
					body: JSON.stringify({ name: deckName.trim(), cardInstanceIds }),
				});
			}
			return api<DeckDetail>("/decks", {
				method: "POST",
				body: JSON.stringify({ name: deckName.trim(), cardInstanceIds, active: true }),
			});
		},
		onSuccess: async (saved) => {
			playTone("success");
			if (!editingDeckId) setDeck(saved.id);
			setBuildOpen(false);
			setEditingDeckId(null);
			setSelectedCards([]);
			setDeckName("");
			setCardSearch("");
			setDebouncedSearch("");
			setCardPage(1);
			await Promise.all([
				qc.invalidateQueries({ queryKey: ["decks"] }),
				qc.invalidateQueries({ queryKey: ["deck", saved.id] }),
				qc.invalidateQueries({ queryKey: ["deck-inventory"] }),
			]);
		},
	});

	function resetFilters() {
		setCardSearch("");
		setDebouncedSearch("");
		setRarityFilter("ALL");
		setSort("recent");
		setMinPower("");
		setDebouncedMinPower("");
		setCardPage(1);
	}

	function openCreateDeck() {
		setEditingDeckId(null);
		setSelectedCards([]);
		setDeckName("");
		resetFilters();
		setBuildOpen(true);
	}

	function openEditDeck(detail: DeckDetail) {
		setEditingDeckId(detail.id);
		setDeckName(detail.name);
		setSelectedCards(detail.cards.map((entry) => entry.cardInstance));
		resetFilters();
		setInspectDeckId(null);
		setBuildOpen(true);
	}

	function toggle(card: AvailableCard) {
		const isSelected = selectedIds.has(card.id);
		if (!isSelected && selectedCards.length >= 5) {
			playTone("error");
			return;
		}
		playTone(isSelected ? "cardSlide" : "cardFlip");
		setSelectedCards((current) => (isSelected ? current.filter((item) => item.id !== card.id) : [...current, card]));
	}

	return (
		<div className="page battle-page">
			<header className="page-header battle-page-header">
				<div>
					<span className="eyebrow">ARÈNE WIKICARD</span>
					<h1>Combat</h1>
					<p>Préparez votre escouade de cinq cartes, lancez un duel et remportez trois manches.</p>
				</div>
				<Button className="battle-compose-cta" onClick={openCreateDeck}>
					<Plus size={17} />
					Composer un deck
				</Button>
			</header>

			<section className="battle-command-strip" aria-label="État de l’arène">
				<article className={incomingInvitations.length ? "attention" : ""}>
					<BellRing size={17} />
					<div><span>Invitations</span><strong>{incomingInvitations.length}</strong></div>
				</article>
				<article>
					<Swords size={17} />
					<div><span>Combats actifs</span><strong>{activeBattles.length}</strong></div>
				</article>
				<article>
					<Zap size={17} />
					<div><span>Défis envoyés</span><strong>{outgoingInvitations.length}</strong></div>
				</article>
				<article>
					<Shield size={17} />
					<div><span>Format</span><strong>3 manches</strong></div>
				</article>
			</section>

			{incomingInvitations.length > 0 && (
				<Panel className="battle-pending-panel">
					<div className="battle-pending-heading">
						<div>
							<span className="eyebrow">INVITATION EN ATTENTE</span>
							<h2>Un joueur vous attend dans l’arène</h2>
							<p>Acceptez directement ici avec un deck complet, sans ouvrir d’abord le détail du combat.</p>
						</div>
						<span className="battle-pending-count">{incomingInvitations.length}</span>
					</div>
					<div className="battle-pending-list">
						{incomingInvitations.map((battle) => (
							<article className="battle-pending-card" key={battle.id}>
								<div className="battle-pending-player">
									<span className="battle-pending-avatar">
										{battle.challenger.avatarUrl ? <img src={battle.challenger.avatarUrl} alt="" /> : battle.challenger.username.slice(0, 1).toUpperCase()}
									</span>
									<div>
										<small>CHALLENGER</small>
										<strong>@{battle.challenger.username}</strong>
									</div>
								</div>
								<label>
									<span>Deck à engager</span>
									<select value={deck} onChange={(event) => setDeck(event.target.value)}>
										<option value="">Choisir un deck</option>
										{decks.data?.map((item) => (
											<option key={item.id} value={item.id} disabled={item.cardCount !== 5}>
												{item.name} · {item.cardCount}/5
											</option>
										))}
									</select>
								</label>
								<div className="battle-pending-actions">
									<button type="button" disabled={declineInvitation.isPending || acceptInvitation.isPending} onClick={() => declineInvitation.mutate(battle.id)}>
										<X size={15} /> Refuser
									</button>
									<Button
										disabled={!deck || acceptInvitation.isPending || declineInvitation.isPending || !decks.data?.some((item) => item.id === deck && item.cardCount === 5)}
										onClick={() => acceptInvitation.mutate({ battleId: battle.id, deckId: deck })}>
										<Swords size={15} /> Accepter
									</Button>
								</div>
							</article>
						))}
					</div>
					{acceptInvitation.isError && <p className="form-error">{acceptInvitation.error.message}</p>}
					{declineInvitation.isError && <p className="form-error">{declineInvitation.error.message}</p>}
				</Panel>
			)}

			{Boolean(decks.data?.length) && (
				<Panel className="decks-panel battle-loadouts-panel">
					<div className="panel-title">
						<div>
							<span className="eyebrow">VOS LOADOUTS</span>
							<h2>Decks prêts au combat</h2>
						</div>
						<Layers3 />
					</div>
					<div className="deck-list battle-deck-list">
						{decks.data?.map((item, index) => (
							<div className={`deck-list-row battle-deck-row ${item.active ? "active" : ""}`} key={item.id}>
								<button type="button" className="battle-deck-open" onClick={() => setInspectDeckId(item.id)}>
									<span className="battle-deck-index">{String(index + 1).padStart(2, "0")}</span>
									<span className="battle-deck-copy">
										<span>
											<b>{item.name}</b>
											{item.active && <i>ACTIF</i>}
										</span>
										<span className="battle-deck-pips" aria-label={`${item.cardCount} cartes sur 5`}>
											{Array.from({ length: 5 }).map((_, slot) => (
												<i key={slot} className={slot < item.cardCount ? "filled" : ""} />
											))}
										</span>
									</span>
									<Eye size={16} />
								</button>
								<div className="deck-list-actions">
									{!item.active && (
										<button disabled={activate.isPending || item.cardCount !== 5} onClick={() => activate.mutate(item.id)}>
											Activer
										</button>
									)}
									<button onClick={() => setInspectDeckId(item.id)}>Voir</button>
								</div>
							</div>
						))}
					</div>
					{activate.isError && (
						<p className="form-error" role="alert">
							{activate.error.message}
						</p>
					)}
				</Panel>
			)}

			<section className="battle-protocol" aria-label="Règles du duel">
				<div>
					<span className="eyebrow">DUEL V2</span>
					<h2>Chaque manche change la meilleure carte à jouer.</h2>
				</div>
				<div className="battle-protocol-track">
					<span><b>01</b> Assaut <small>ATK</small></span>
					<span><b>02</b> Forteresse <small>DEF</small></span>
					<span><b>03</b> Puissance <small>PWR</small></span>
					<span><b>04</b> Tactique <small>ATK + DEF</small></span>
					<span><b>05</b> Final <small>ÉQUILIBRE</small></span>
				</div>
			</section>

			<div className="battle-layout">
				<Panel className="challenge-panel">
					<div className="panel-title">
						<div>
							<span className="eyebrow">NOUVEAU DUEL</span>
							<h2>Défier un joueur</h2>
						</div>
						<UserRoundSearch />
					</div>
					<label>
						Choisir un ami
						<select
							value={friendOpponent}
							onChange={(event) => {
								setFriendOpponent(event.target.value);
								if (event.target.value) setOpponent("");
							}}>
							<option value="">Sélectionner un ami</option>
							{friends.data?.friends.map((friend) => (
								<option key={friend.friendshipId} value={friend.user.username}>
									@{friend.user.username} · niv. {friend.user.level}
								</option>
							))}
						</select>
					</label>
					<div className="battle-challenge-separator"><span>ou</span></div>
					<label>
						Pseudo libre
						<input
							value={opponent}
							onChange={(event) => {
								setOpponent(event.target.value);
								if (event.target.value) setFriendOpponent("");
							}}
							placeholder="Pseudo du joueur"
							autoComplete="off"
						/>
					</label>
					<label>
						Votre deck
						<select value={deck} onChange={(event) => setDeck(event.target.value)}>
							<option value="">Choisir un deck</option>
							{decks.data?.map((item) => (
								<option key={item.id} value={item.id} disabled={item.cardCount !== 5}>
									{item.name} · {item.cardCount}/5
								</option>
							))}
						</select>
					</label>
					{decks.data?.length === 0 && <p className="muted">Créez d’abord un deck avec cinq cartes disponibles.</p>}
					<Button
						disabled={!(friendOpponent || opponent.trim()) || !deck || challenge.isPending || !decks.data?.some((item) => item.id === deck && item.cardCount === 5)}
						onClick={() => {
							requestPushNotificationsFromGameplayAction();
							challenge.mutate();
						}}>
						<Zap size={17} />
						Envoyer le défi
					</Button>
					{challenge.error && (
						<span className="form-error" role="alert">
							{challenge.error.message}
						</span>
					)}
				</Panel>

				<Panel className="battle-history-panel">
					<div className="panel-title">
						<div>
							<span className="eyebrow">HISTORIQUE</span>
							<h2>Vos duels</h2>
						</div>
						<Swords />
					</div>
					<div className="battle-list">
						{battles.data?.map((item) => (
							<Link to="/battle/$id" params={{ id: item.id }} key={item.id} className="battle-row">
								<div>
									<b>@{item.challenger.username}</b>
									<span> vs </span>
									<b>@{item.opponent.username}</b>
								</div>
								<span className={`status-pill ${item.status.toLowerCase()}`}>{item.status}</span>
								<strong>
									{item.challengerScore} - {item.opponentScore}
								</strong>
							</Link>
						))}
						{battles.data?.length === 0 && (
							<div className="battle-empty-state">
								<span>
									<Swords size={24} />
								</span>
								<h3>La table est libre</h3>
								<p>Aucun duel pour le moment. Préparez cinq cartes et lancez le premier défi.</p>
							</div>
						)}
					</div>
				</Panel>
			</div>

			<Modal open={Boolean(inspectDeckId)} onClose={() => setInspectDeckId(null)} title="Votre deck" className="deck-detail-modal">
				{inspectedDeck.isPending || !inspectedDeck.data ? (
					<div className="deck-detail-loading">Chargement du deck…</div>
				) : (
					<div className="deck-detail-view">
						<header className="deck-detail-hero">
							<div className="deck-detail-heading">
								<span className="eyebrow">LOADOUT DE COMBAT</span>
								<h2>{inspectedDeck.data.name}</h2>
								<p>Une composition de cinq cartes prête pour les duels.</p>
							</div>
							<div className="deck-detail-status">
								<span className="deck-card-count">{inspectedDeck.data.cards.length}/5 CARTES</span>
								{inspectedDeck.data.active && <span className="deck-active-badge">ACTIF</span>}
							</div>
						</header>

						<div className="deck-detail-stats" aria-label="Statistiques du deck">
							<div>
								<span>PWR TOTAL</span>
								<strong>{inspectedDeckStats.power.toLocaleString("fr-FR")}</strong>
							</div>
							<div>
								<span>ATK TOTAL</span>
								<strong>{inspectedDeckStats.attack.toLocaleString("fr-FR")}</strong>
							</div>
							<div>
								<span>DEF TOTAL</span>
								<strong>{inspectedDeckStats.defense.toLocaleString("fr-FR")}</strong>
							</div>
						</div>

						<section className="deck-detail-board">
							<div className="deck-detail-board-head">
								<div>
									<span className="eyebrow">COMPOSITION</span>
									<h3>Les cinq cartes du deck</h3>
								</div>
								<small>Ordre de jeu libre pendant le combat</small>
							</div>
							<div className="deck-detail-cards">
								{inspectedDeck.data.cards.map((entry) => (
									<div className="deck-detail-card" key={entry.id}>
										<span>{String(entry.slot + 1).padStart(2, "0")}</span>
										<WikiCard card={entry.cardInstance.definition} compact />
									</div>
								))}
							</div>
						</section>

						<footer className="deck-detail-actions">
							<button
								type="button"
								className="danger"
								onClick={() =>
									setRemove({
										id: inspectedDeck.data.id,
										name: inspectedDeck.data.name,
										active: inspectedDeck.data.active,
										cardCount: inspectedDeck.data.cards.length,
										updatedAt: "",
									})
								}>
								Supprimer
							</button>
							<div>
								{!inspectedDeck.data.active && (
									<button
										type="button"
										disabled={activate.isPending || inspectedDeck.data.cards.length !== 5}
										onClick={() => activate.mutate(inspectedDeck.data.id)}>
										Activer
									</button>
								)}
								<Button onClick={() => openEditDeck(inspectedDeck.data)}>
									<Pencil size={15} />
									Modifier le deck
								</Button>
							</div>
						</footer>
					</div>
				)}
			</Modal>

			<Modal open={buildOpen} onClose={() => setBuildOpen(false)} title={editingDeckId ? "Modifier le deck" : "Atelier de deck"} className="deck-builder-modal">
				<form
					className="deck-builder-form"
					onSubmit={(event: FormEvent<HTMLFormElement>) => {
						event.preventDefault();
						if (selectedCards.length === 5 && deckName.trim()) saveDeck.mutate();
					}}>
					<header className="deck-builder-hero">
						<div>
							<span className="eyebrow">{editingDeckId ? "RÉGLAGES DU LOADOUT" : "PRÉPARATION DE COMBAT"}</span>
							<h2>{editingDeckId ? "Ajustez votre escouade" : "Assemblez votre escouade"}</h2>
							<p>Cinq cartes, cinq manches maximum. Les filtres sont appliqués côté serveur pour garder l’atelier rapide même avec une grosse collection.</p>
						</div>
						<div className={`deck-builder-counter ${selectedCards.length === 5 ? "complete" : ""}`}>
							<strong>{selectedCards.length}</strong>
							<span>/ 5</span>
							<small>{selectedCards.length === 5 ? "PRÊT" : "CARTES"}</small>
						</div>
					</header>

					<div className="deck-builder-progress" aria-hidden="true">
						{Array.from({ length: 5 }).map((_, index) => (
							<span key={index} className={index < selectedCards.length ? "filled" : ""} />
						))}
					</div>

					<div className="deck-builder-layout">
						<aside className="deck-loadout">
							<label className="deck-name-field">
								<span>Nom du deck</span>
								<input
									value={deckName}
									onChange={(event) => setDeckName(event.target.value)}
									minLength={1}
									maxLength={40}
									required
									placeholder="Ex. Les explorateurs"
									autoComplete="off"
								/>
							</label>

							<div className="deck-loadout-heading">
								<div>
									<span className="eyebrow">LOADOUT</span>
									<h3>Vos 5 emplacements</h3>
								</div>
								<small>Touchez une carte pour la retirer</small>
							</div>

							<div className="deck-loadout-stats" aria-label="Statistiques de la sélection">
								<span>
									<small>PWR</small>
									<b>{selectedDeckStats.power.toLocaleString("fr-FR")}</b>
								</span>
								<span>
									<small>ATK</small>
									<b>{selectedDeckStats.attack.toLocaleString("fr-FR")}</b>
								</span>
								<span>
									<small>DEF</small>
									<b>{selectedDeckStats.defense.toLocaleString("fr-FR")}</b>
								</span>
							</div>

							<div className="deck-builder-slots">
								{Array.from({ length: 5 }).map((_, index) => {
									const card = selectedCards[index];
									const image = card ? (card.definition.imageOverrideUrl ?? card.definition.article.imageUrl) : null;
									return card ? (
										<button type="button" className="deck-slot filled" key={card.id} onClick={() => toggle(card)}>
											<span className="deck-slot-number">{String(index + 1).padStart(2, "0")}</span>
											<span className="deck-slot-art">{image ? <img src={image} alt="" /> : <BookOpen size={17} />}</span>
											<span className="deck-slot-copy">
												<b>{card.definition.article.title}</b>
												<small>
													{card.definition.power} PWR · {card.definition.rarity.replaceAll("_", " ")}
												</small>
											</span>
											<X size={14} />
										</button>
									) : (
										<div className="deck-slot empty" key={index}>
											<span className="deck-slot-number">{String(index + 1).padStart(2, "0")}</span>
											<span className="deck-slot-art">
												<Plus size={17} />
											</span>
											<span className="deck-slot-copy">
												<b>Emplacement libre</b>
												<small>Choisissez une carte</small>
											</span>
										</div>
									);
								})}
							</div>
						</aside>

						<section className="deck-inventory">
							<div className="deck-inventory-head">
								<div>
									<span className="eyebrow">COLLECTION DISPONIBLE</span>
									<h3>Choisissez vos cartes</h3>
								</div>
								<span>{cards.data ? `${cards.data.total} résultat${cards.data.total > 1 ? "s" : ""}` : "Chargement…"}</span>
							</div>

							<div className="deck-inventory-tools">
								<label className="deck-search">
									<Search size={16} />
									<input
										value={cardSearch}
										onChange={(event) => setCardSearch(event.target.value)}
										placeholder="Rechercher un nom, une rareté…"
										aria-label="Rechercher une carte pour le deck"
									/>
								</label>
								<div className="deck-filter-grid">
									<label>
										<span>Rareté</span>
										<select
											value={rarityFilter}
											onChange={(event) => {
												setRarityFilter(event.target.value as RarityFilter);
												setCardPage(1);
											}}>
											{RARITIES.map((option) => (
												<option value={option.value} key={option.value}>
													{option.label}
												</option>
											))}
										</select>
									</label>
									<label>
										<span>Trier par</span>
										<select
											value={sort}
											onChange={(event) => {
												setSort(event.target.value as DeckSort);
												setCardPage(1);
											}}>
											{SORTS.map((option) => (
												<option value={option.value} key={option.value}>
													{option.label}
												</option>
											))}
										</select>
									</label>
									<label>
										<span>PWR min.</span>
										<input
											type="number"
											min={0}
											inputMode="numeric"
											value={minPower}
											onChange={(event) => {
												setMinPower(event.target.value);
												setCardPage(1);
											}}
											placeholder="0"
										/>
									</label>
									<button type="button" className="deck-filter-reset" onClick={resetFilters} title="Réinitialiser les filtres">
										<RotateCcw size={15} />
										<span>Reset</span>
									</button>
								</div>
							</div>

							<div className="deck-picker deck-picker-visual" aria-busy={cards.isFetching}>
								{cards.data?.items.map((card) => {
									const selectedIndex = selectedCards.findIndex((item) => item.id === card.id);
									const active = selectedIndex !== -1;
									return (
										<div key={card.id} className={`deck-picker-card ${active ? "selected" : ""}`}>
											{active && (
												<span className="deck-picker-order">
													<Check size={11} />
													{selectedIndex + 1}
												</span>
											)}
											<WikiCard card={card.definition} compact onClick={() => toggle(card)} />
											<div className="deck-picker-meta">
												<span>{active ? "Dans le deck" : "Ajouter"}</span>
												<small>n°{card.serialNumber}</small>
											</div>
										</div>
									);
								})}
								{cards.isPending && <p className="deck-builder-empty">Chargement de vos cartes…</p>}
								{!cards.isPending && cards.data?.items.length === 0 && (
									<div className="deck-builder-empty">
										<BookOpen size={22} />
										<b>Aucune carte trouvée</b>
										<span>Modifiez les filtres ou ouvrez de nouveaux packs.</span>
									</div>
								)}
							</div>

							<div className="deck-pagination">
								<button
									type="button"
									disabled={!cards.data || cards.data.page <= 1 || cards.isFetching}
									onClick={() => setCardPage((page) => Math.max(1, page - 1))}>
									<ChevronLeft size={15} />
									Précédent
								</button>
								<span>
									Page <b>{cards.data?.page ?? cardPage}</b> / {cards.data?.pages ?? 1}
								</span>
								<button
									type="button"
									disabled={!cards.data || cards.data.page >= cards.data.pages || cards.isFetching}
									onClick={() => setCardPage((page) => page + 1)}>
									Suivant
									<ChevronRight size={15} />
								</button>
							</div>
						</section>
					</div>

					{saveDeck.isError && (
						<p className="form-error deck-builder-error" role="alert">
							{saveDeck.error.message}
						</p>
					)}

					<footer className="deck-builder-footer">
						<div>
							<strong>
								{selectedCards.length === 5
									? editingDeckId
										? "Modifications prêtes"
										: "Deck prêt à être enregistré"
									: `${5 - selectedCards.length} carte${5 - selectedCards.length > 1 ? "s" : ""} à choisir`}
							</strong>
							<span>{editingDeckId ? "Le deck conserve son statut actif ou inactif." : "Le nouveau deck deviendra automatiquement votre deck actif."}</span>
						</div>
						<Button disabled={selectedCards.length !== 5 || !deckName.trim() || saveDeck.isPending}>
							{saveDeck.isPending ? "Enregistrement…" : editingDeckId ? "Enregistrer les modifications" : "Créer et activer"}
						</Button>
					</footer>
				</form>
			</Modal>

			<Modal open={Boolean(remove)} onClose={() => setRemove(null)} title="Supprimer ce deck">
				<div className="stack-form">
					<p>Supprimer « {remove?.name} » ? Ses cartes redeviendront disponibles.</p>
					{deleteDeck.isError && (
						<p className="form-error" role="alert">
							{deleteDeck.error.message}
						</p>
					)}
					<Button disabled={deleteDeck.isPending} onClick={() => remove && deleteDeck.mutate(remove.id)}>
						Supprimer le deck
					</Button>
				</div>
			</Modal>
		</div>
	);
}
