import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import {
	ArrowLeftRight,
	Check,
	Clock3,
	Crown,
	Handshake,
	History,
	Mail,
	MessageCircle,
	PackageCheck,
	ReceiptText,
	Search,
	Send,
	ShieldAlert,
	ShieldCheck,
	Sparkles,
	Swords,
	TimerReset,
	UserPlus,
	Users,
	X,
} from "lucide-react";
import { api } from "../lib/api";
import { BACKGROUND_RESYNC_MS, getRealtimeSocket } from "../lib/realtime";
import type { CardDefinition, CardInstance } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
import { CardDetailModal } from "../components/CardDetailModal";
import { Button, Modal, Panel, Tabs } from "../components/ui";
import { ReportAction } from "../components/ReportAction";

type SocialUser = {
	id: string;
	username: string;
	avatarUrl?: string | null;
	role: "USER" | "VIP" | "ADMIN";
	level: number;
	xp: number;
	wins: number;
	losses: number;
};

type Friendship = { friendshipId: string; since: string; user: SocialUser };
type FriendRequest = { id: string; createdAt: string; user: SocialUser };
type FriendsPayload = { friends: Friendship[]; incoming: FriendRequest[]; outgoing: FriendRequest[] };
type FriendMessage = { id: string; senderId: string; recipientId: string; body: string; createdAt: string };
type FriendMessagesPayload = { retentionDays: number; messages: FriendMessage[] };

type TradeStatus = "PENDING_RECIPIENT" | "PENDING_FINAL_CONFIRMATION" | "COMPLETED" | "DECLINED" | "CANCELLED";
type TradeItem = {
	id: string;
	side: "INITIATOR" | "RECIPIENT";
	snapshot: { title?: string; serialNumber?: string; rarity?: string; marketValue?: string };
	cardInstance: CardInstance & { ownerId?: string };
};
type Trade = {
	id: string;
	initiatorId: string;
	recipientId: string;
	status: TradeStatus;
	initiatorMessage?: string | null;
	recipientMessage?: string | null;
	createdAt: string;
	updatedAt: string;
	completedAt?: string | null;
	initiator: SocialUser;
	recipient: SocialUser;
	items: TradeItem[];
};

type Me = SocialUser & { email: string };

function hasExternalLink(text: string): boolean {
	const candidates = text.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
	return candidates.some((candidate) => {
		try {
			return new URL(candidate).origin !== window.location.origin;
		} catch {
			return false;
		}
	});
}

const statusCopy: Record<TradeStatus, string> = {
	PENDING_RECIPIENT: "Réponse attendue",
	PENDING_FINAL_CONFIRMATION: "Confirmation finale",
	COMPLETED: "Terminé",
	DECLINED: "Refusé",
	CANCELLED: "Annulé",
};

function avatar(user: SocialUser) {
	return user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : user.username.slice(0, 1).toUpperCase();
}

function tradeParty(trade: Trade, meId: string) {
	return trade.initiatorId === meId ? trade.recipient : trade.initiator;
}

function tradeItems(trade: Trade, side: "INITIATOR" | "RECIPIENT") {
	return trade.items.filter((item) => item.side === side);
}

function TradeCards({ items, emptyLabel }: { items: TradeItem[]; emptyLabel: string }) {
	if (!items.length) return <div className="trade-empty-offer">{emptyLabel}</div>;
	return (
		<div className="trade-mini-cards">
			{items.map((item) => (
				<article key={item.id}>
					{(item.cardInstance.definition.imageOverrideUrl ?? item.cardInstance.definition.article.imageUrl) ? (
						<img src={item.cardInstance.definition.imageOverrideUrl ?? item.cardInstance.definition.article.imageUrl ?? ""} alt="" />
					) : (
						<span className="trade-card-fallback">
							<Sparkles size={18} />
						</span>
					)}
					<div>
						<strong>{item.snapshot.title ?? item.cardInstance.definition.article.title}</strong>
						<small>
							{String(item.snapshot.rarity ?? item.cardInstance.definition.rarity).replaceAll("_", " ")}
							{item.snapshot.serialNumber ? ` · #${item.snapshot.serialNumber}` : ""}
						</small>
					</div>
				</article>
			))}
		</div>
	);
}

function TradeReceipt({ trade, meId, admin = false }: { trade: Trade; meId: string; admin?: boolean }) {
	const other = tradeParty(trade, meId);
	return (
		<article className={`trade-receipt trade-${trade.status.toLowerCase()}`}>
			<header>
				<div className="trade-receipt-title">
					<span className="trade-receipt-icon">
						{trade.status === "COMPLETED" ? (
							<ReceiptText size={18} />
						) : trade.status === "PENDING_FINAL_CONFIRMATION" ? (
							<PackageCheck size={18} />
						) : (
							<Clock3 size={18} />
						)}
					</span>
					<div>
						<small>{admin ? `ÉCHANGE ${trade.id.slice(0, 8).toUpperCase()}` : `AVEC @${other.username}`}</small>
						<strong>{statusCopy[trade.status]}</strong>
					</div>
				</div>
				<div className="trade-receipt-meta">
					<time>{new Date(trade.completedAt ?? trade.updatedAt).toLocaleString("fr-FR")}</time>
					<code>#{trade.id.slice(0, 8)}</code>
				</div>
			</header>
			<div className="trade-contract">
				<section>
					<div className="trade-party">
						<span>{avatar(trade.initiator)}</span>
						<div>
							<small>ÉMETTEUR</small>
							<b>@{trade.initiator.username}</b>
						</div>
					</div>
					<TradeCards items={tradeItems(trade, "INITIATOR")} emptyLabel="Aucune carte" />
				</section>
				<div className="trade-contract-arrow">
					<ArrowLeftRight size={20} />
				</div>
				<section>
					<div className="trade-party">
						<span>{avatar(trade.recipient)}</span>
						<div>
							<small>DESTINATAIRE</small>
							<b>@{trade.recipient.username}</b>
						</div>
					</div>
					<TradeCards items={tradeItems(trade, "RECIPIENT")} emptyLabel="Rien en retour" />
				</section>
			</div>
			{(trade.initiatorMessage || trade.recipientMessage) && (
				<div className="trade-notes">
					{trade.initiatorMessage && (
						<article>
							<span>Message de @{trade.initiator.username}</span>
							<p>{trade.initiatorMessage}</p>
						</article>
					)}
					{trade.recipientMessage && (
						<article>
							<span>Réponse de @{trade.recipient.username}</span>
							<p>{trade.recipientMessage}</p>
						</article>
					)}
				</div>
			)}
			{trade.status === "COMPLETED" && (
				<footer>
					<ShieldCheck size={15} />
					<span>Reçu d’échange conservé · transfert finalisé</span>
				</footer>
			)}
		</article>
	);
}

function CardPicker({ items, selected, onToggle, allowEmpty = false }: { items: CardInstance[]; selected: string[]; onToggle(id: string): void; allowEmpty?: boolean }) {
	return (
		<div className="trade-picker-wrap">
			<div className="trade-picker-status">
				<span>
					{selected.length} carte{selected.length > 1 ? "s" : ""} sélectionnée{selected.length > 1 ? "s" : ""}
				</span>
				{allowEmpty && selected.length === 0 && <small>Vous pouvez valider sans donner de carte.</small>}
			</div>
			<div className="trade-card-picker">
				{items.map((card) => {
					const checked = selected.includes(card.id);
					const art = card.definition.imageOverrideUrl ?? card.definition.article.imageUrl;
					return (
						<button type="button" key={card.id} className={checked ? "trade-pick-card selected" : "trade-pick-card"} onClick={() => onToggle(card.id)}>
							<span className="trade-pick-art">{art ? <img src={art} alt="" /> : <Sparkles size={22} />}</span>
							<span>
								<strong>{card.definition.article.title}</strong>
								<small>
									{card.definition.rarity.replaceAll("_", " ")} · #{card.serialNumber}
								</small>
							</span>
							<i>{checked ? <Check size={15} /> : null}</i>
						</button>
					);
				})}
			</div>
		</div>
	);
}

export function FriendsPage() {
	const qc = useQueryClient();
	const [tab, setTab] = useState("friends");
	const [feedback, setFeedback] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [tradeTarget, setTradeTarget] = useState<SocialUser | null>(null);
	const [respondTrade, setRespondTrade] = useState<Trade | null>(null);
	const [selectedCards, setSelectedCards] = useState<string[]>([]);
	const [chatTarget, setChatTarget] = useState<SocialUser | null>(null);
	const [chatDraft, setChatDraft] = useState("");
	const [tradeMessage, setTradeMessage] = useState("");
	const [responseMessage, setResponseMessage] = useState("");
	const chatEndRef = useRef<HTMLDivElement | null>(null);

	const me = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me"), staleTime: 30_000 });
	const social = useQuery({ queryKey: ["social", "friends"], queryFn: () => api<FriendsPayload>("/friends") });
	const chat = useQuery({
		queryKey: ["social", "messages", chatTarget?.id],
		queryFn: () => api<FriendMessagesPayload>(`/friends/${chatTarget!.id}/messages`),
		enabled: Boolean(chatTarget),
		refetchInterval: chatTarget ? BACKGROUND_RESYNC_MS : false,
		refetchOnWindowFocus: true,
	});
	const trades = useQuery({
		queryKey: ["social", "trades"],
		queryFn: () => api<Trade[]>("/trades"),
		refetchInterval: BACKGROUND_RESYNC_MS,
		refetchOnWindowFocus: true,
	});
	const collection = useQuery({
		queryKey: ["social", "trade-cards"],
		queryFn: () => api<{ items: CardInstance[] }>("/collection/instances?usable=true&page=1&limit=100"),
		enabled: Boolean(tradeTarget || respondTrade),
	});
	const adminTrades = useQuery({
		queryKey: ["social", "admin-trades"],
		queryFn: () => api<Trade[]>("/admin/trades?limit=100"),
		enabled: me.data?.role === "ADMIN" && tab === "audit",
	});

	const activeTrades = (trades.data ?? []).filter((trade) => trade.status === "PENDING_RECIPIENT" || trade.status === "PENDING_FINAL_CONFIRMATION");
	const history = (trades.data ?? []).filter((trade) => !["PENDING_RECIPIENT", "PENDING_FINAL_CONFIRMATION"].includes(trade.status));

	useEffect(() => {
		if (!chatTarget) return;
		chatEndRef.current?.scrollIntoView({ block: "end" });
	}, [chatTarget, chat.data?.messages.length]);

	useEffect(() => {
		if (!chatTarget || !me.data?.id) return;
		const socket = getRealtimeSocket();
		const onFriendMessage = (message: FriendMessage) => {
			const belongsToConversation =
				(message.senderId === me.data!.id && message.recipientId === chatTarget.id) || (message.senderId === chatTarget.id && message.recipientId === me.data!.id);
			if (!belongsToConversation) return;
			qc.setQueryData<FriendMessagesPayload>(["social", "messages", chatTarget.id], (current) => {
				if (!current || current.messages.some((item) => item.id === message.id)) return current;
				return { ...current, messages: [...current.messages, message].slice(-100) };
			});
		};
		socket.on("friend:message", onFriendMessage);
		return () => {
			socket.off("friend:message", onFriendMessage);
		};
	}, [chatTarget, me.data?.id, qc]);

	function toggleCard(id: string) {
		setSelectedCards((current) => (current.includes(id) ? current.filter((item) => item !== id) : current.length >= 20 ? current : [...current, id]));
	}

	async function action(callback: () => Promise<void>, success?: string) {
		setBusy(true);
		setError("");
		setFeedback("");
		try {
			await callback();
			if (success) setFeedback(success);
			await Promise.all([
				qc.invalidateQueries({ queryKey: ["social"] }),
				qc.invalidateQueries({ queryKey: ["notifications"] }),
				qc.invalidateQueries({ queryKey: ["cards"] }),
			]);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Une erreur est survenue.");
		} finally {
			setBusy(false);
		}
	}

	function sendFriendRequest(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = event.currentTarget;
		const identity = String(new FormData(form).get("identity") ?? "").trim();
		void action(async () => {
			await api("/friends/requests", { method: "POST", body: JSON.stringify({ identity }) });
			form.reset();
		}, "Demande d’ami envoyée.");
	}

	function acceptFriend(id: string) {
		void action(() => api(`/friends/requests/${id}/accept`, { method: "POST", body: "{}" }).then(() => undefined), "Vous êtes maintenant amis.");
	}

	function declineFriend(id: string) {
		void action(() => api(`/friends/requests/${id}/decline`, { method: "POST", body: "{}" }).then(() => undefined));
	}

	function removeFriend(user: SocialUser) {
		if (!window.confirm(`Retirer @${user.username} de vos amis ? Votre conversation sera supprimée et les échanges en attente seront annulés.`)) return;
		void action(() => api(`/friends/${user.id}`, { method: "DELETE" }).then(() => undefined), "Ami retiré.");
	}

	function openChat(user: SocialUser) {
		setChatDraft("");
		setChatTarget(user);
	}

	function sendChatMessage(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!chatTarget) return;
		const targetId = chatTarget.id;
		const body = chatDraft.trim();
		if (!body) return;
		setBusy(true);
		setError("");
		void api<FriendMessage>(`/friends/${targetId}/messages`, { method: "POST", body: JSON.stringify({ body }) })
			.then((message) => {
				setChatDraft("");
				qc.setQueryData<FriendMessagesPayload>(["social", "messages", targetId], (current) => {
					if (!current || current.messages.some((item) => item.id === message.id)) return current;
					return { ...current, messages: [...current.messages, message].slice(-100) };
				});
			})
			.catch((cause) => setError(cause instanceof Error ? cause.message : "Impossible d’envoyer le message."))
			.finally(() => setBusy(false));
	}

	function beginTrade(user: SocialUser) {
		setSelectedCards([]);
		setTradeMessage("");
		setTradeTarget(user);
	}

	function submitTrade() {
		if (!tradeTarget || selectedCards.length === 0) return;
		void action(async () => {
			await api("/trades", { method: "POST", body: JSON.stringify({ friendId: tradeTarget.id, cardInstanceIds: selectedCards, message: tradeMessage.trim() || undefined }) });
			setTradeTarget(null);
			setSelectedCards([]);
			setTradeMessage("");
			setTab("trades");
		}, "Proposition d’échange envoyée.");
	}

	function openTradeResponse(trade: Trade) {
		setSelectedCards([]);
		setResponseMessage("");
		setRespondTrade(trade);
	}

	function answerTrade(accept: boolean) {
		if (!respondTrade) return;
		void action(
			async () => {
				await api(`/trades/${respondTrade.id}/respond`, {
					method: "POST",
					body: JSON.stringify({ accept, cardInstanceIds: accept ? selectedCards : [], message: responseMessage.trim() || undefined }),
				});
				setRespondTrade(null);
				setSelectedCards([]);
				setResponseMessage("");
			},
			accept ? "Votre contrepartie est validée. L’émetteur doit maintenant confirmer." : "Échange refusé."
		);
	}

	function confirmTrade(trade: Trade) {
		if (!window.confirm("Confirmer définitivement cet échange ? Les cartes affichées seront transférées immédiatement.")) return;
		void action(() => api(`/trades/${trade.id}/confirm`, { method: "POST", body: "{}" }).then(() => undefined), "Échange terminé. Le reçu est disponible dans l’historique.");
	}

	function cancelTrade(trade: Trade) {
		void action(() => api(`/trades/${trade.id}/cancel`, { method: "POST", body: "{}" }).then(() => undefined), "Échange annulé.");
	}

	const tabs = [
		{
			value: "friends",
			label: (
				<>
					<Users size={15} /> Amis <b>{social.data?.friends.length ?? 0}</b>
				</>
			),
		},
		{
			value: "requests",
			label: (
				<>
					<UserPlus size={15} /> Demandes {(social.data?.incoming.length ?? 0) > 0 && <b>{social.data?.incoming.length}</b>}
				</>
			),
		},
		{
			value: "trades",
			label: (
				<>
					<ArrowLeftRight size={15} /> Échanges {activeTrades.length > 0 && <b>{activeTrades.length}</b>}
				</>
			),
		},
		{
			value: "history",
			label: (
				<>
					<History size={15} /> Historique
				</>
			),
		},
		...(me.data?.role === "ADMIN"
			? [
					{
						value: "audit",
						label: (
							<>
								<ShieldCheck size={15} /> Audit
							</>
						),
					},
				]
			: []),
	];

	return (
		<div className="page social-page">
			<header className="social-hero">
				<div>
					<span className="eyebrow">ESPACE SOCIAL</span>
					<h1>Amis & échanges</h1>
					<p>Ajoutez des joueurs de confiance, discutez simplement avec eux et échangez vos cartes avec une double validation.</p>
				</div>
				<div className="social-hero-mark">
					<Handshake />
					<span>TRADES SÉCURISÉS</span>
				</div>
			</header>

			<Panel className="friend-search-panel">
				<div className="friend-search-copy">
					<span className="friend-search-icon">
						<Search size={18} />
					</span>
					<div>
						<strong>Trouver un joueur</strong>
						<small>Recherche exacte par pseudo ou adresse e-mail.</small>
					</div>
				</div>
				<form onSubmit={sendFriendRequest}>
					<label>
						<Mail size={16} />
						<input name="identity" minLength={3} maxLength={254} required placeholder="Pseudo ou e-mail…" autoComplete="off" />
					</label>
					<Button disabled={busy}>
						<UserPlus size={16} /> Demander en ami
					</Button>
				</form>
			</Panel>

			{error && (
				<p className="social-feedback error" role="alert">
					{error}
				</p>
			)}
			{feedback && (
				<p className="social-feedback" role="status">
					{feedback}
				</p>
			)}

			<div className="social-tabs">
				<Tabs items={tabs} value={tab} onChange={setTab} />
			</div>

			{tab === "friends" && (
				<section>
					<div className="section-heading">
						<div>
							<span className="eyebrow">VOTRE CERCLE</span>
							<h2>Mes amis</h2>
						</div>
					</div>
					<div className="friends-grid">
						{social.data?.friends.map(({ user, since }) => (
							<article className="friend-card" key={user.id}>
								<div className="friend-card-top">
									<span className="friend-avatar">{avatar(user)}</span>
									<div>
										<small>NIV. {user.level}</small>
										<h3>@{user.username}</h3>
										<span>
											{user.wins} victoire{user.wins > 1 ? "s" : ""}
										</span>
									</div>
									{user.role === "VIP" && <Crown size={16} />}
								</div>
								<div className="friend-card-stats">
									<span>
										<b>{user.wins}</b>
										<small>Victoires</small>
									</span>
									<span>
										<b>{user.level}</b>
										<small>Niveau</small>
									</span>
									<span>
										<b>{new Date(since).toLocaleDateString("fr-FR", { month: "short", year: "2-digit" })}</b>
										<small>Amis depuis</small>
									</span>
								</div>
								<div className="friend-card-actions">
									<Link to="/friends/$userId" params={{ userId: user.id }} className="wc-button secondary">
										Profil
									</Link>
									<button type="button" className="wc-button secondary" onClick={() => openChat(user)}>
										<MessageCircle size={15} /> Message
									</button>
									<Button onClick={() => beginTrade(user)}>
										<ArrowLeftRight size={15} /> Échanger
									</Button>
								</div>
								<button type="button" className="friend-remove" onClick={() => removeFriend(user)}>
									Retirer
								</button>
							</article>
						))}
						{!social.isLoading && !social.data?.friends.length && (
							<Panel className="social-empty">
								<Users size={28} />
								<h3>Votre liste est vide</h3>
								<p>Utilisez la recherche ci-dessus pour envoyer votre première demande.</p>
							</Panel>
						)}
					</div>
				</section>
			)}

			{tab === "requests" && (
				<div className="requests-layout">
					<section>
						<div className="section-heading">
							<div>
								<span className="eyebrow">À VOUS DE JOUER</span>
								<h2>Demandes reçues</h2>
							</div>
						</div>
						<div className="request-stack">
							{social.data?.incoming.map((request) => (
								<article className="friend-request-card" key={request.id}>
									<span className="friend-avatar">{avatar(request.user)}</span>
									<div>
										<b>@{request.user.username}</b>
										<small>
											Niveau {request.user.level} · {request.user.wins} victoires
										</small>
									</div>
									<div>
										<Button disabled={busy} onClick={() => acceptFriend(request.id)}>
											<Check size={15} /> Accepter
										</Button>
										<button type="button" disabled={busy} onClick={() => declineFriend(request.id)}>
											<X size={15} /> Refuser
										</button>
									</div>
								</article>
							))}
							{!social.data?.incoming.length && <Panel className="social-empty compact">Aucune demande reçue.</Panel>}
						</div>
					</section>
					<section>
						<div className="section-heading">
							<div>
								<span className="eyebrow">EN ATTENTE</span>
								<h2>Demandes envoyées</h2>
							</div>
						</div>
						<div className="request-stack">
							{social.data?.outgoing.map((request) => (
								<article className="friend-request-card outgoing" key={request.id}>
									<span className="friend-avatar">{avatar(request.user)}</span>
									<div>
										<b>@{request.user.username}</b>
										<small>Envoyée le {new Date(request.createdAt).toLocaleDateString("fr-FR")}</small>
									</div>
									<Clock3 size={18} />
								</article>
							))}
							{!social.data?.outgoing.length && <Panel className="social-empty compact">Aucune demande en attente.</Panel>}
						</div>
					</section>
				</div>
			)}

			{tab === "trades" && (
				<section className="trades-section">
					<div className="section-heading">
						<div>
							<span className="eyebrow">DOUBLE VALIDATION</span>
							<h2>Échanges en cours</h2>
						</div>
						<p>Une carte reste bloquée jusqu’à validation finale ou annulation.</p>
					</div>
					<div className="trade-stack">
						{activeTrades.map((trade) => {
							const amInitiator = trade.initiatorId === me.data?.id;
							const mustRespond = !amInitiator && trade.status === "PENDING_RECIPIENT";
							const mustConfirm = amInitiator && trade.status === "PENDING_FINAL_CONFIRMATION";
							return (
								<div key={trade.id} className="trade-active-wrap">
									<TradeReceipt trade={trade} meId={me.data?.id ?? ""} />
									<div className="trade-next-action">
										{mustRespond && (
											<>
												<div>
													<b>Votre réponse est attendue</b>
													<span>Choisissez éventuellement des cartes à proposer en retour.</span>
												</div>
												<Button onClick={() => openTradeResponse(trade)}>Répondre à l’échange</Button>
											</>
										)}
										{mustConfirm && (
											<>
												<div>
													<b>Dernière vérification</b>
													<span>La contrepartie est figée. Vérifiez les deux côtés avant le transfert.</span>
												</div>
												<Button onClick={() => confirmTrade(trade)} disabled={busy}>
													<ShieldCheck size={16} /> Confirmer définitivement
												</Button>
											</>
										)}
										{!mustRespond && !mustConfirm && (
											<div>
												<b>En attente de l’autre joueur</b>
												<span>Vous serez prévenu en direct dès qu’une action est requise.</span>
											</div>
										)}
										<button type="button" className="trade-cancel" disabled={busy} onClick={() => cancelTrade(trade)}>
											Annuler
										</button>
									</div>
								</div>
							);
						})}
						{!activeTrades.length && (
							<Panel className="social-empty">
								<ArrowLeftRight size={28} />
								<h3>Aucun échange en cours</h3>
								<p>Depuis un ami, sélectionnez “Échanger” pour proposer une ou plusieurs cartes.</p>
							</Panel>
						)}
					</div>
				</section>
			)}

			{tab === "history" && (
				<section className="trades-section">
					<div className="section-heading">
						<div>
							<span className="eyebrow">REÇUS</span>
							<h2>Historique des échanges</h2>
						</div>
						<p>Les échanges terminés restent consultables avec leur identifiant et leur contenu.</p>
					</div>
					<div className="trade-stack">
						{history.map((trade) => (
							<TradeReceipt key={trade.id} trade={trade} meId={me.data?.id ?? ""} />
						))}
						{!history.length && <Panel className="social-empty compact">Aucun reçu d’échange pour le moment.</Panel>}
					</div>
				</section>
			)}

			{tab === "audit" && me.data?.role === "ADMIN" && (
				<section className="trades-section admin-trades">
					<div className="section-heading">
						<div>
							<span className="eyebrow">ADMINISTRATION</span>
							<h2>Journal des échanges</h2>
						</div>
						<p>Vue globale destinée au support et à la vérification des reçus.</p>
					</div>
					<div className="trade-stack">
						{adminTrades.data?.map((trade) => (
							<TradeReceipt key={trade.id} trade={trade} meId={me.data?.id ?? ""} admin />
						))}
					</div>
				</section>
			)}

			<Modal open={Boolean(chatTarget)} onClose={() => setChatTarget(null)} title={chatTarget ? `@${chatTarget.username}` : "Messages"} className="friend-chat-modal">
				{chatTarget && (
					<div className="friend-chat">
						<div className="friend-chat-retention">
							<TimerReset size={18} />
							<div>
								<b>Messages éphémères · 7 jours</b>
								<span>Chaque message est automatiquement supprimé 7 jours après son envoi. Retirer cet ami efface aussi la conversation.</span>
							</div>
						</div>
						<div className="friend-chat-log" role="log" aria-live="polite">
							{chat.isLoading && <div className="friend-chat-empty">Chargement…</div>}
							{chat.isError && <div className="friend-chat-empty">Impossible de charger cette conversation.</div>}
							{!chat.isLoading && !chat.isError && !(chat.data?.messages.length ?? 0) && (
								<div className="friend-chat-empty">Aucun message récent. Dites simplement bonjour.</div>
							)}
							{chat.data?.messages.map((message) => {
								const mine = message.senderId === me.data?.id;
								const external = hasExternalLink(message.body);
								return (
									<div key={message.id} className={mine ? "friend-message mine" : "friend-message"}>
										<p>{message.body}</p>
										{external && (
											<div className="external-link-warning" role="note">
												<ShieldAlert size={14} />
												<span>Lien externe à WikiCard. Vérifiez la destination avant de l’ouvrir ou de partager des informations.</span>
											</div>
										)}
										<div className="friend-message-tools">
											<time>
												{new Date(message.createdAt).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
											</time>
											{!mine && <ReportAction targetType="MESSAGE" targetId={message.id} compact />}
										</div>
									</div>
								);
							})}
							<div ref={chatEndRef} />
						</div>
						<form className="friend-chat-compose" onSubmit={sendChatMessage}>
							<textarea
								value={chatDraft}
								onChange={(event) => setChatDraft(event.target.value)}
								maxLength={500}
								rows={2}
								placeholder="Écrire un message…"
								aria-label={`Message pour @${chatTarget.username}`}
							/>
							<div>
								<small>{chatDraft.length}/500</small>
								<Button disabled={busy || !chatDraft.trim()}>
									<Send size={15} /> Envoyer
								</Button>
							</div>
						</form>
					</div>
				)}
			</Modal>

			<Modal
				open={Boolean(tradeTarget)}
				onClose={() => setTradeTarget(null)}
				title={tradeTarget ? `Proposer un échange à @${tradeTarget.username}` : "Nouvel échange"}
				className="trade-modal">
				<div className="trade-modal-intro">
					<span>
						<ArrowLeftRight size={20} />
					</span>
					<div>
						<b>Choisissez ce que vous donnez</b>
						<p>Ces cartes seront verrouillées pendant la négociation. L’autre joueur pourra proposer des cartes, ou ne rien donner.</p>
					</div>
				</div>
				<CardPicker items={collection.data?.items ?? []} selected={selectedCards} onToggle={toggleCard} />
				<label className="trade-message-field">
					<span>
						Message avec la demande <small>optionnel · conservé avec le reçu</small>
					</span>
					<textarea
						value={tradeMessage}
						onChange={(event) => setTradeMessage(event.target.value)}
						maxLength={500}
						rows={2}
						placeholder="Ex. Je cherche surtout ta carte légendaire…"
					/>
					<small>{tradeMessage.length}/500</small>
				</label>
				<div className="trade-modal-actions">
					<button type="button" onClick={() => setTradeTarget(null)}>
						Annuler
					</button>
					<Button disabled={busy || selectedCards.length === 0} onClick={submitTrade}>
						<Handshake size={16} /> Envoyer la proposition
					</Button>
				</div>
			</Modal>

			<Modal open={Boolean(respondTrade)} onClose={() => setRespondTrade(null)} title="Répondre à l’échange" className="trade-modal">
				{respondTrade && (
					<>
						<div className="trade-response-offer">
							<span className="eyebrow">CE QUE VOUS RECEVRIEZ</span>
							<TradeCards items={tradeItems(respondTrade, "INITIATOR")} emptyLabel="Aucune carte" />
						</div>
						<div className="trade-modal-intro">
							<span>
								<PackageCheck size={20} />
							</span>
							<div>
								<b>Votre contrepartie</b>
								<p>Sélectionnez zéro, une ou plusieurs cartes. Une fois validée, l’offre revient à @{respondTrade.initiator.username} pour confirmation finale.</p>
							</div>
						</div>
						<CardPicker items={collection.data?.items ?? []} selected={selectedCards} onToggle={toggleCard} allowEmpty />
						<label className="trade-message-field">
							<span>
								Message avec votre réponse <small>optionnel · conservé avec le reçu</small>
							</span>
							<textarea
								value={responseMessage}
								onChange={(event) => setResponseMessage(event.target.value)}
								maxLength={500}
								rows={2}
								placeholder="Ajouter un mot à votre réponse…"
							/>
							<small>{responseMessage.length}/500</small>
						</label>
						<div className="trade-modal-actions split">
							<button type="button" className="danger" disabled={busy} onClick={() => answerTrade(false)}>
								Refuser l’échange
							</button>
							<Button disabled={busy} onClick={() => answerTrade(true)}>
								<Check size={16} /> Valider ma réponse
							</Button>
						</div>
					</>
				)}
			</Modal>
		</div>
	);
}

type FriendProfile = {
	user: SocialUser & {
		createdAt: string;
		guildMemberships: Array<{ role: string; guild: { id: string; name: string; tag: string; logoUrl?: string | null; level: number } }>;
	};
	collection: { copies: number; discovered: number; items: CardDefinition[] };
	showcase: Array<{ id: string; slot: number; cardInstance: CardInstance }>;
};

export function FriendProfilePage() {
	const { userId } = useParams({ strict: false }) as { userId: string };
	const [detailCard, setDetailCard] = useState<CardDefinition | null>(null);
	const query = useQuery({ queryKey: ["social", "profile", userId], queryFn: () => api<FriendProfile>(`/friends/${userId}/profile`) });
	const profile = query.data;
	const guild = profile?.user.guildMemberships[0]?.guild;

	if (query.isLoading)
		return (
			<div className="page">
				<Panel>Chargement du profil…</Panel>
			</div>
		);
	if (query.isError || !profile)
		return (
			<div className="page">
				<Panel>
					<p className="form-error">{query.error?.message ?? "Profil indisponible."}</p>
				</Panel>
			</div>
		);

	return (
		<div className="page friend-profile-page">
			<Link to="/friends" className="friend-profile-back">
				<Users size={15} /> Retour aux amis
			</Link>
			<header className="friend-profile-hero">
				<span className="friend-profile-avatar">{avatar(profile.user)}</span>
				<div>
					<span className="eyebrow">PROFIL AMI</span>
					<h1>@{profile.user.username}</h1>
					<p>
						Niveau {profile.user.level} · membre depuis {new Date(profile.user.createdAt).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}
					</p>
				</div>
				{profile.user.role === "VIP" && (
					<span className="friend-vip">
						<Crown size={16} /> VIP
					</span>
				)}
				<ReportAction targetType="PROFILE" targetId={profile.user.id} className="profile-report-action" />
			</header>

			<div className="friend-profile-stats">
				<article>
					<strong>{profile.collection.copies}</strong>
					<span>Cartes au total</span>
				</article>
				<article>
					<strong>{profile.collection.discovered}</strong>
					<span>Cartes différentes</span>
				</article>
				<article>
					<strong>{profile.user.wins}</strong>
					<span>Batailles gagnées</span>
				</article>
				<article>
					<strong>{guild ? `[${guild.tag}]` : "—"}</strong>
					<span>{guild?.name ?? "Sans guilde"}</span>
				</article>
			</div>

			<section className="friend-showcase">
				<div className="section-heading">
					<div>
						<span className="eyebrow">VITRINE</span>
						<h2>Ses 5 cartes en vedette</h2>
					</div>
				</div>
				<div className="friend-showcase-row">
					{profile.showcase.map((slot) => (
						<div key={slot.id} className="showcase-card">
							<span>#{slot.slot + 1}</span>
							<WikiCard card={slot.cardInstance.definition} compact onClick={() => setDetailCard(slot.cardInstance.definition)} />
						</div>
					))}
					{Array.from({ length: Math.max(0, 5 - profile.showcase.length) }).map((_, index) => (
						<div className="showcase-placeholder" key={index}>
							<Sparkles size={24} />
							<span>Emplacement libre</span>
						</div>
					))}
				</div>
			</section>

			<section className="friend-collection">
				<div className="section-heading">
					<div>
						<span className="eyebrow">COLLECTION</span>
						<h2>Cartes découvertes</h2>
					</div>
					<span>{profile.collection.discovered} différentes</span>
				</div>
				<div className="collection-grid friend-collection-grid">
					{profile.collection.items.map((card) => (
						<div className="owned-card-wrap" key={card.id}>
							<WikiCard card={card} compact onClick={() => setDetailCard(card)} />
							{(card._count?.instances ?? 0) > 1 && <span className="copy-count">×{card._count?.instances}</span>}
						</div>
					))}
				</div>
			</section>
			<CardDetailModal card={detailCard} onClose={() => setDetailCard(null)} contextLabel={`Profil de @${profile.user.username}`} />
		</div>
	);
}
