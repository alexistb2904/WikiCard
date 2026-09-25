import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookOpen, Check, Layers3, Plus, Search, Swords, UserRoundSearch, X, Zap } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import type { CardDefinition } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
import { Button, Modal, Panel } from "../components/ui";
import { playTone } from "../stores/audio";

interface Deck {
	id: string;
	name: string;
	active: boolean;
	cards: unknown[];
}
interface AvailableCard {
	id: string;
	serialNumber: string;
	definition: CardDefinition;
}
interface Battle {
	id: string;
	status: string;
	challenger: { username: string };
	opponent: { username: string };
	challengerScore: number;
	opponentScore: number;
}

export function BattlePage() {
	const qc = useQueryClient();
	const [opponent, setOpponent] = useState("");
	const [deck, setDeck] = useState("");
	const [buildOpen, setBuildOpen] = useState(false);
	const [remove, setRemove] = useState<Deck | null>(null);
	const [selected, setSelected] = useState<string[]>([]);
	const [cardSearch, setCardSearch] = useState("");
	const decks = useQuery({ queryKey: ["decks"], queryFn: () => api<Deck[]>("/decks") });
	const battles = useQuery({ queryKey: ["battles"], queryFn: () => api<Battle[]>("/battles"), refetchInterval: 10_000 });
	const cards = useQuery({
		queryKey: ["deck-available-cards"],
		queryFn: () => api<{ items: AvailableCard[]; total: number }>("/collection/instances?usable=true&limit=100"),
		enabled: buildOpen,
	});
	useEffect(() => {
		if (!deck && decks.data?.length) setDeck(decks.data.find((item) => item.active)?.id ?? decks.data[0]?.id ?? "");
	}, [decks.data, deck]);

	const filteredCards = useMemo(() => {
		const query = cardSearch.trim().toLocaleLowerCase("fr");
		if (!query) return cards.data?.items ?? [];
		return (cards.data?.items ?? []).filter((card) => {
			const haystack = `${card.definition.article.title} ${card.definition.article.description ?? ""} ${card.definition.rarity}`.toLocaleLowerCase("fr");
			return haystack.includes(query);
		});
	}, [cards.data?.items, cardSearch]);

	const selectedCards = useMemo(
		() => selected.map((id) => cards.data?.items.find((card) => card.id === id)).filter((card): card is AvailableCard => Boolean(card)),
		[selected, cards.data?.items],
	);

	const challenge = useMutation({
		mutationFn: () => api("/battles", { method: "POST", body: JSON.stringify({ opponentUsername: opponent.trim(), deckId: deck }) }),
		onSuccess: async () => {
			playTone("battle");
			setOpponent("");
			await qc.invalidateQueries({ queryKey: ["battles"] });
		},
	});
	const activate = useMutation({
		mutationFn: (id: string) => api(`/decks/${id}/active`, { method: "PATCH", body: "{}" }),
		onSuccess: async (_, id) => {
			playTone("success");
			setDeck(id);
			await qc.invalidateQueries({ queryKey: ["decks"] });
		},
	});
	const deleteDeck = useMutation({
		mutationFn: (id: string) => api(`/decks/${id}`, { method: "DELETE" }),
		onSuccess: async (_, id) => {
			if (deck === id) setDeck("");
			setRemove(null);
			await Promise.all([qc.invalidateQueries({ queryKey: ["decks"] }), qc.invalidateQueries({ queryKey: ["deck-available-cards"] })]);
		},
	});
	const compose = useMutation({
		mutationFn: async (name: string) => {
			const created = await api<{ id: string }>("/decks", { method: "POST", body: JSON.stringify({ name }) });
			await api(`/decks/${created.id}/cards`, { method: "PUT", body: JSON.stringify({ cardInstanceIds: selected }) });
			await api(`/decks/${created.id}/active`, { method: "PATCH", body: JSON.stringify({}) });
			return created;
		},
		onSuccess: async (created) => {
			playTone("success");
			setDeck(created.id);
			setBuildOpen(false);
			setSelected([]);
			setCardSearch("");
			await qc.invalidateQueries({ queryKey: ["decks"] });
			await qc.invalidateQueries({ queryKey: ["deck-available-cards"] });
		},
	});

	function toggle(id: string) {
		const isSelected = selected.includes(id);
		if (!isSelected && selected.length >= 5) {
			playTone("error");
			return;
		}
		playTone(isSelected ? "cardSlide" : "cardFlip");
		setSelected((current) => (isSelected ? current.filter((item) => item !== id) : [...current, id]));
	}

	return (
		<div className="page battle-page">
			<header className="page-header battle-page-header">
				<div>
					<span className="eyebrow">ARÈNE WIKICARD</span>
					<h1>Combat</h1>
					<p>Préparez votre escouade de cinq cartes, lancez un duel et remportez trois manches.</p>
				</div>
				<Button
					className="battle-compose-cta"
					onClick={() => {
						setSelected([]);
						setCardSearch("");
						setBuildOpen(true);
					}}>
					<Plus size={17} />
					Composer un deck
				</Button>
			</header>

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
								<span className="battle-deck-index">{String(index + 1).padStart(2, "0")}</span>
								<div className="battle-deck-copy">
									<div>
										<b>{item.name}</b>
										{item.active && <span>ACTIF</span>}
									</div>
									<div className="battle-deck-pips" aria-label={`${item.cards.length} cartes sur 5`}>
										{Array.from({ length: 5 }).map((_, slot) => (
											<i key={slot} className={slot < item.cards.length ? "filled" : ""} />
										))}
									</div>
								</div>
								<div className="deck-list-actions">
									{!item.active && (
										<button disabled={activate.isPending} onClick={() => activate.mutate(item.id)}>
											Activer
										</button>
									)}
									<button onClick={() => setRemove(item)}>Supprimer</button>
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
						Pseudo adverse
						<input value={opponent} onChange={(event) => setOpponent(event.target.value)} placeholder="Pseudo du joueur" />
					</label>
					<label>
						Votre deck
						<select value={deck} onChange={(event) => setDeck(event.target.value)}>
							<option value="">Choisir un deck</option>
							{decks.data?.map((item) => (
								<option key={item.id} value={item.id}>
									{item.name} · {item.cards.length}/5
								</option>
							))}
						</select>
					</label>
					{decks.data?.length === 0 && <p className="muted">Créez d’abord un deck avec cinq cartes disponibles.</p>}
					<Button disabled={!opponent.trim() || !deck || challenge.isPending} onClick={() => challenge.mutate()}>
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

			<Modal open={buildOpen} onClose={() => setBuildOpen(false)} title="Atelier de deck" className="deck-builder-modal">
				<form
					className="deck-builder-form"
					onSubmit={(event: FormEvent<HTMLFormElement>) => {
						event.preventDefault();
						const name = String(new FormData(event.currentTarget).get("name")).trim();
						if (selected.length === 5) compose.mutate(name);
					}}>
					<header className="deck-builder-hero">
						<div>
							<span className="eyebrow">PRÉPARATION DE COMBAT</span>
							<h2>Assemblez votre escouade</h2>
							<p>Cinq cartes, cinq manches maximum. Composez un deck lisible en un coup d’œil.</p>
						</div>
						<div className={`deck-builder-counter ${selected.length === 5 ? "complete" : ""}`}>
							<strong>{selected.length}</strong>
							<span>/ 5</span>
							<small>{selected.length === 5 ? "PRÊT" : "CARTES"}</small>
						</div>
					</header>

					<div className="deck-builder-progress" aria-hidden="true">
						{Array.from({ length: 5 }).map((_, index) => (
							<span key={index} className={index < selected.length ? "filled" : ""} />
						))}
					</div>

					<div className="deck-builder-layout">
						<aside className="deck-loadout">
							<label className="deck-name-field">
								<span>Nom du deck</span>
								<input name="name" minLength={1} maxLength={40} required placeholder="Ex. Les explorateurs" autoComplete="off" />
							</label>

							<div className="deck-loadout-heading">
								<div>
									<span className="eyebrow">LOADOUT</span>
									<h3>Vos 5 emplacements</h3>
								</div>
								<small>Cliquez pour retirer</small>
							</div>

							<div className="deck-builder-slots">
								{Array.from({ length: 5 }).map((_, index) => {
									const card = selectedCards[index];
									const image = card ? card.definition.imageOverrideUrl ?? card.definition.article.imageUrl : null;
									return card ? (
										<button type="button" className="deck-slot filled" key={card.id} onClick={() => toggle(card.id)}>
											<span className="deck-slot-number">{String(index + 1).padStart(2, "0")}</span>
											<span className="deck-slot-art">
												{image ? <img src={image} alt="" /> : <BookOpen size={17} />}
											</span>
											<span className="deck-slot-copy">
												<b>{card.definition.article.title}</b>
												<small>{card.definition.power} PWR · {card.definition.rarity.replaceAll("_", " ")}</small>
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

							<div className="deck-loadout-tip">
								<Check size={16} />
								<span>Une carte ajoutée disparaît de vos autres decks disponibles tant qu’elle est utilisée ici.</span>
							</div>
						</aside>

						<section className="deck-inventory">
							<div className="deck-inventory-head">
								<div>
									<span className="eyebrow">COLLECTION DISPONIBLE</span>
									<h3>Choisissez vos cartes</h3>
								</div>
								<span>{filteredCards.length} affichée{filteredCards.length > 1 ? "s" : ""}</span>
							</div>

							<label className="deck-search">
								<Search size={16} />
								<input
									value={cardSearch}
									onChange={(event) => setCardSearch(event.target.value)}
									placeholder="Rechercher un nom, une rareté…"
									aria-label="Rechercher une carte pour le deck"
								/>
							</label>

							<div className="deck-picker deck-picker-visual">
								{filteredCards.map((card) => {
									const selectedIndex = selected.indexOf(card.id);
									const active = selectedIndex !== -1;
									return (
										<div key={card.id} className={`deck-picker-card ${active ? "selected" : ""}`}>
											{active && (
												<span className="deck-picker-order">
													<Check size={11} />
													{selectedIndex + 1}
												</span>
											)}
											<WikiCard card={card.definition} compact onClick={() => toggle(card.id)} />
											<div className="deck-picker-meta">
												<span>{active ? "Dans le deck" : "Ajouter"}</span>
												<small>n°{card.serialNumber}</small>
											</div>
										</div>
									);
								})}
								{cards.isPending && <p className="deck-builder-empty">Chargement de vos cartes…</p>}
								{!cards.isPending && filteredCards.length === 0 && (
									<div className="deck-builder-empty">
										<BookOpen size={22} />
										<b>{cardSearch ? "Aucune carte trouvée" : "Collection vide"}</b>
										<span>{cardSearch ? "Essayez une autre recherche." : "Ouvrez des packs pour obtenir des cartes."}</span>
									</div>
								)}
							</div>
						</section>
					</div>

					{(cards.data?.total ?? 0) > 100 && <p className="muted deck-builder-limit">Les 100 cartes disponibles les plus récentes sont affichées.</p>}
					{compose.isError && (
						<p className="form-error" role="alert">
							{compose.error.message}
						</p>
					)}

					<footer className="deck-builder-footer">
						<div>
							<strong>{selected.length === 5 ? "Deck prêt à être enregistré" : `${5 - selected.length} carte${5 - selected.length > 1 ? "s" : ""} à choisir`}</strong>
							<span>Le nouveau deck deviendra automatiquement votre deck actif.</span>
						</div>
						<Button disabled={selected.length !== 5 || compose.isPending}>
							{compose.isPending ? "Enregistrement…" : "Enregistrer et activer"}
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
