import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, Swords, UserRoundSearch, Zap } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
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
			await qc.invalidateQueries({ queryKey: ["decks"] });
			await qc.invalidateQueries({ queryKey: ["deck-available-cards"] });
		},
	});
	function toggle(id: string) {
		setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : current.length < 5 ? [...current, id] : current));
	}
	return (
		<div className="page battle-page">
			<header className="page-header">
				<div>
					<span className="eyebrow">ARÈNE WIKICARD</span>
					<h1>Combat</h1>
					<p>Choisissez cinq cartes, préparez votre deck et défiez un autre joueur.</p>
				</div>
				<Button
					onClick={() => {
						setSelected([]);
						setBuildOpen(true);
					}}>
					<Plus size={17} />
					Composer un deck
				</Button>
			</header>
			{Boolean(decks.data?.length) && (
				<Panel className="decks-panel">
					<div className="panel-title">
						<div>
							<span className="eyebrow">PRÉPARATION</span>
							<h2>Vos decks</h2>
						</div>
					</div>
					<div className="deck-list">
						{decks.data?.map((item) => (
							<div className="deck-list-row" key={item.id}>
								<div>
									<b>{item.name}</b>
									<small>
										{item.cards.length}/5 cartes{item.active ? " · Actif" : ""}
									</small>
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
				<Panel>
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
			<Modal open={buildOpen} onClose={() => setBuildOpen(false)} title="Composer un deck">
				<form
					className="stack-form"
					onSubmit={(event: FormEvent<HTMLFormElement>) => {
						event.preventDefault();
						const name = String(new FormData(event.currentTarget).get("name")).trim();
						if (selected.length === 5) compose.mutate(name);
					}}>
					<label>
						Nom du deck
						<input name="name" minLength={1} maxLength={40} required placeholder="Ex. Les explorateurs" />
					</label>
					<div className="deck-picker-head">
						<span>Sélectionnez 5 cartes disponibles</span>
						<strong>{selected.length}/5</strong>
					</div>
					<div className="deck-picker deck-picker-visual">
						{cards.data?.items.map((card) => {
							const active = selected.includes(card.id);
							return (
								<div key={card.id} className={`deck-picker-card ${active ? "selected" : ""}`}>
									<WikiCard card={card.definition} compact onClick={() => toggle(card.id)} />
									<div>
										<span>{active ? "Dans le deck" : "Ajouter"}</span>
										<small>n°{card.serialNumber}</small>
									</div>
								</div>
							);
						})}
						{cards.isPending && <p>Chargement de vos cartes…</p>}
						{cards.data?.items.length === 0 && <p>Ouvrez des packs pour obtenir des cartes.</p>}
					</div>
					{(cards.data?.total ?? 0) > 100 && <p className="muted">Les 100 cartes disponibles les plus récentes sont affichées.</p>}
					{compose.isError && (
						<p className="form-error" role="alert">
							{compose.error.message}
						</p>
					)}
					<Button disabled={selected.length !== 5 || compose.isPending}>Enregistrer et activer le deck</Button>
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
