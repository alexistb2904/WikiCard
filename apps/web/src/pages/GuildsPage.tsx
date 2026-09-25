import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	AlertTriangle,
	Check,
	Crown,
	Eye,
	Gift,
	Heart,
	Mail,
	Plus,
	Search,
	Shield,
	ShoppingBag,
	Sparkles,
	Swords,
	Target,
	Trash2,
	Trophy,
	UserMinus,
	Users,
	X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import type { CardDefinition } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
import { CardDetailModal } from "../components/CardDetailModal";
import { Button, Modal, Panel } from "../components/ui";

interface Guild {
	id: string;
	name: string;
	tag: string;
	description: string | null;
	power: number;
	level: number;
	xp: number;
	owner: { username: string };
	_count: { members: number };
}
interface Membership {
	id: string;
	role: "OWNER" | "OFFICER" | "MEMBER";
	guild: { id: string; name: string; tag: string; description: string | null; level: number; xp: number; power: number };
}
interface Invitation {
	id: string;
	guild: { name: string; tag: string };
	inviter: { username: string };
}
interface GuildDetail extends Guild {
	members: Array<{
		id: string;
		role: "OWNER" | "OFFICER" | "MEMBER";
		joinedAt: string;
		user: {
			username: string;
			avatarUrl: string | null;
			level: number;
			xp: number;
			wins: number;
			losses: number;
			_count: { cards: number; decks: number };
		};
	}>;
}
interface MemberDetail {
	role: string;
	joinedAt: string;
	user: {
		username: string;
		avatarUrl: string | null;
		level: number;
		xp: number;
		wins: number;
		losses: number;
		winRatio: number;
		collection: { copies: number; discovered: number };
	};
	decks: Array<{
		id: string;
		name: string;
		active: boolean;
		cards: Array<{ slot: number; cardInstance: { id: string; definition: { article: { title: string }; rarity: string; power: number } } }>;
	}>;
	cards: {
		items: Array<{ id: string; serialNumber: string; definition: CardDefinition }>;
		total: number;
		pages: number;
	};
}
interface PublicProfile {
	id: string;
	username: string;
	avatarUrl: string | null;
	role: string;
	level: number;
	xp: number;
	wins: number;
	losses: number;
	createdAt: string;
	collection: { copies: number; discovered: number };
	guildMemberships: Array<{ role: string; guild: { name: string; tag: string; logoUrl: string | null } }>;
	showcase: Array<{
		id: string;
		slot: number;
		cardInstance: { id: string; serialNumber: string; definition: CardDefinition };
	}>;
}
interface GuildCompetition {
	period: { key: string; startsAt: string; endsAt: string };
	points: {
		victory: number;
		victoryCount: number;
		sales: number;
		saleCount: number;
		community: number;
		communityCount: number;
		quests: number;
		total: number;
	};
	quests: Array<{
		key: string;
		title: string;
		description: string;
		eventType: "BATTLE_WIN" | "SELL_CARD" | "GUILD_CARD_GIFT";
		target: number;
		pointsReward: number;
		progress: number;
		completedAt: string | null;
		completed: boolean;
	}>;
	reward: { packsPerMember: number; awardedOnce: boolean };
}
interface WishlistCard {
	id: string;
	rarity: string;
	power: number;
	article: { title: string; imageUrl: string | null };
}
interface WishlistItem {
	id: string;
	userId: string;
	cardDefinitionId: string;
	createdAt: string;
	mine: boolean;
	canGift: boolean;
	requester: { id: string; username: string; avatarUrl: string | null; level: number };
	definition: WishlistCard;
}
interface WishlistPayload {
	giftAvailableToday: boolean;
	dailyGiftLimit: number;
	items: WishlistItem[];
}

type GuildConfirmAction =
	| { type: "kick"; memberId: string; username: string }
	| { type: "transfer"; memberId: string; username: string }
	| { type: "dissolve"; guildName: string }
	| null;

function GuildAvatar({ src, label, large = false }: { src?: string | null; label: string; large?: boolean }) {
	return <span className={`guild-member-avatar ${large ? "big" : ""} ${src ? "has-image" : ""}`}>{src ? <img src={src} alt="" /> : label.slice(0, 1).toUpperCase()}</span>;
}

function ProgressBar({ value, max }: { value: number; max: number }) {
	const percent = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
	return (
		<span className="guild-progress-track">
			<i style={{ width: `${percent}%` }} />
		</span>
	);
}

export function GuildsPage() {
	const qc = useQueryClient();
	const [createOpen, setCreateOpen] = useState(false);
	const [inviteOpen, setInviteOpen] = useState(false);
	const [wishlistOpen, setWishlistOpen] = useState(false);
	const [wishSearch, setWishSearch] = useState("");
	const [selectedGuildId, setSelectedGuildId] = useState<string | null>(null);
	const [selectedMember, setSelectedMember] = useState<string | null>(null);
	const [detailCard, setDetailCard] = useState<CardDefinition | null>(null);
	const [confirmAction, setConfirmAction] = useState<GuildConfirmAction>(null);

	const guilds = useQuery({ queryKey: ["guilds"], queryFn: () => api<Guild[]>("/guilds") });
	const mine = useQuery({ queryKey: ["guild-me"], queryFn: () => api<Membership | null>("/guilds/me") });
	const invitations = useQuery({ queryKey: ["guild-invitations"], queryFn: () => api<Invitation[]>("/guild-invitations") });
	const guildDetail = useQuery({
		queryKey: ["guild-detail", selectedGuildId],
		queryFn: () => api<GuildDetail>(`/guilds/${selectedGuildId}`),
		enabled: Boolean(selectedGuildId),
	});
	const competition = useQuery({
		queryKey: ["guild-competition", selectedGuildId],
		queryFn: () => api<GuildCompetition>(`/guilds/${selectedGuildId}/competition`),
		enabled: Boolean(selectedGuildId),
	});
	const ownCompetitionQuery = useQuery({
		queryKey: ["guild-competition", mine.data?.guild.id],
		queryFn: () => api<GuildCompetition>(`/guilds/${mine.data!.guild.id}/competition`),
		enabled: Boolean(mine.data?.guild.id),
	});
	const isOwnGuild = Boolean(mine.data?.guild.id && selectedGuildId === mine.data.guild.id);
	const memberDetail = useQuery({
		queryKey: ["guild-member-detail", selectedGuildId, selectedMember],
		queryFn: () => api<MemberDetail>(`/guilds/${selectedGuildId}/members/${encodeURIComponent(selectedMember!)}`),
		enabled: Boolean(selectedGuildId && selectedMember && isOwnGuild),
	});
	const publicProfile = useQuery({
		queryKey: ["public-player-profile", selectedMember],
		queryFn: () => api<PublicProfile>(`/user/${encodeURIComponent(selectedMember!)}`),
		enabled: Boolean(selectedMember),
	});
	const selectedMembership = guildDetail.data?.members.find((member) => member.user.username === selectedMember) ?? null;
	const wishlist = useQuery({
		queryKey: ["guild-wishlist", mine.data?.guild.id],
		queryFn: () => api<WishlistPayload>(`/guilds/${mine.data!.guild.id}/wishlist`),
		enabled: Boolean(mine.data?.guild.id),
	});
	const wishlistCatalog = useQuery({
		queryKey: ["guild-wishlist-catalog", mine.data?.guild.id, wishSearch],
		queryFn: () => api<WishlistCard[]>(`/guilds/${mine.data!.guild.id}/wishlist/catalog?q=${encodeURIComponent(wishSearch.trim())}`),
		enabled: Boolean(mine.data?.guild.id && wishlistOpen && wishSearch.trim().length >= 2),
	});

	useEffect(() => {
		if (!selectedGuildId && mine.data?.guild.id) setSelectedGuildId(mine.data.guild.id);
	}, [mine.data, selectedGuildId]);

	const refresh = async () => {
		await Promise.all([
			qc.invalidateQueries({ queryKey: ["guilds"] }),
			qc.invalidateQueries({ queryKey: ["guild-me"] }),
			qc.invalidateQueries({ queryKey: ["guild-invitations"] }),
			qc.invalidateQueries({ queryKey: ["guild-detail"] }),
			qc.invalidateQueries({ queryKey: ["guild-competition"] }),
			qc.invalidateQueries({ queryKey: ["leaderboard"] }),
		]);
	};
	const refreshCommunity = async () => {
		await Promise.all([
			qc.invalidateQueries({ queryKey: ["guild-wishlist"] }),
			qc.invalidateQueries({ queryKey: ["guild-competition"] }),
			qc.invalidateQueries({ queryKey: ["guild-member-detail"] }),
			qc.invalidateQueries({ queryKey: ["public-player-profile"] }),
			qc.invalidateQueries({ queryKey: ["leaderboard"] }),
		]);
	};
	const create = useMutation({
		mutationFn: (form: FormData) =>
			api<{ id: string }>("/guilds", { method: "POST", body: JSON.stringify({ name: form.get("name"), tag: form.get("tag"), description: form.get("description") }) }),
		onSuccess: async (guild) => {
			setCreateOpen(false);
			setSelectedGuildId(guild.id);
			await refresh();
		},
	});
	const invite = useMutation({
		mutationFn: (username: string) => api(`/guilds/${mine.data?.guild.id}/invitations`, { method: "POST", body: JSON.stringify({ username }) }),
		onSuccess: () => setInviteOpen(false),
	});
	const respond = useMutation({
		mutationFn: ({ id, accept }: { id: string; accept: boolean }) => api(`/guild-invitations/${id}/respond`, { method: "POST", body: JSON.stringify({ accept }) }),
		onSuccess: refresh,
	});
	const leave = useMutation({
		mutationFn: () => api(`/guilds/${mine.data?.guild.id}/leave`, { method: "POST", body: "{}" }),
		onSuccess: async () => {
			setSelectedGuildId(null);
			await refresh();
		},
	});
	const kickMember = useMutation({
		mutationFn: (memberId: string) => api(`/guilds/${mine.data?.guild.id}/members/${memberId}`, { method: "DELETE" }),
		onSuccess: async () => {
			setConfirmAction(null);
			setSelectedMember(null);
			await refresh();
		},
	});
	const transferOwner = useMutation({
		mutationFn: (memberId: string) => api(`/guilds/${mine.data?.guild.id}/owner`, { method: "POST", body: JSON.stringify({ memberId }) }),
		onSuccess: async () => {
			setConfirmAction(null);
			setSelectedMember(null);
			await refresh();
		},
	});
	const dissolveGuild = useMutation({
		mutationFn: () => api(`/guilds/${mine.data?.guild.id}`, { method: "DELETE" }),
		onSuccess: async () => {
			setConfirmAction(null);
			setSelectedMember(null);
			setSelectedGuildId(null);
			await refresh();
		},
	});
	const addWish = useMutation({
		mutationFn: (cardDefinitionId: string) => api(`/guilds/${mine.data?.guild.id}/wishlist`, { method: "POST", body: JSON.stringify({ cardDefinitionId }) }),
		onSuccess: async () => {
			setWishlistOpen(false);
			setWishSearch("");
			await refreshCommunity();
		},
	});
	const removeWish = useMutation({
		mutationFn: (wishlistId: string) => api(`/guilds/${mine.data?.guild.id}/wishlist/${wishlistId}`, { method: "DELETE" }),
		onSuccess: refreshCommunity,
	});
	const giftWish = useMutation({
		mutationFn: (wishlistId: string) => api(`/guilds/${mine.data?.guild.id}/wishlist/${wishlistId}/gift`, { method: "POST", body: "{}" }),
		onSuccess: refreshCommunity,
	});

	const ownCompetition = ownCompetitionQuery.data;
	const endsAt = ownCompetition ? new Date(ownCompetition.period.endsAt) : null;
	const confirmPending = kickMember.isPending || transferOwner.isPending || dissolveGuild.isPending;
	const confirmError = kickMember.error ?? transferOwner.error ?? dissolveGuild.error;
	const runConfirmedAction = () => {
		const action = confirmAction;
		if (!action) return;
		if (action.type === "kick") kickMember.mutate(action.memberId);
		else if (action.type === "transfer") transferOwner.mutate(action.memberId);
		else dissolveGuild.mutate();
	};

	return (
		<div className="page guilds-page guild-hall">
			<header className="page-header">
				<div>
					<span className="eyebrow">GUILDES</span>
					<h1>Guildes</h1>
					<p>Retrouvez votre guilde, ses objectifs de la semaine et les demandes de cartes des membres.</p>
				</div>
				{!mine.data && (
					<Button onClick={() => setCreateOpen(true)}>
						<Plus size={17} />
						Créer une guilde
					</Button>
				)}
			</header>

			{!mine.data && Boolean(invitations.data?.length) && (
				<section className="guild-invitations">
					<div className="section-heading">
						<div>
							<span className="eyebrow">INVITATIONS</span>
							<h2>On vous attend</h2>
							<p>Choisissez la guilde que vous souhaitez rejoindre.</p>
						</div>
						<span className="guild-invite-count">{invitations.data?.length} en attente</span>
					</div>
					<div className="guild-invite-list">
						{invitations.data?.map((item) => (
							<article key={item.id} className="guild-invite-card">
								<div className="guild-invite-emblem">{item.guild.tag.slice(0, 2)}</div>
								<div className="guild-invite-copy">
									<div>
										<span>[{item.guild.tag}]</span>
										<strong>{item.guild.name}</strong>
									</div>
									<small>
										<Mail size={13} /> Invitation envoyée par <b>@{item.inviter.username}</b>
									</small>
								</div>
								<div className="guild-invite-actions">
									<Button disabled={respond.isPending} onClick={() => respond.mutate({ id: item.id, accept: true })}>
										<Check size={15} /> Rejoindre
									</Button>
									<button type="button" disabled={respond.isPending} onClick={() => respond.mutate({ id: item.id, accept: false })}>
										<X size={15} /> Décliner
									</button>
								</div>
							</article>
						))}
					</div>
				</section>
			)}

			{mine.data && (
				<>
					<Panel className="my-guild-banner">
						<div className="guild-emblem large">{mine.data.guild.tag.slice(0, 2)}</div>
						<div className="my-guild-copy">
							<span className="eyebrow">VOTRE GUILDE · {mine.data.role}</span>
							<h2>
								[{mine.data.guild.tag}] {mine.data.guild.name}
							</h2>
							<p>{mine.data.guild.description || "Votre quartier général WikiCard."}</p>
						</div>
						<div className="my-guild-stats">
							<span>
								<Shield size={16} />
								<b>{Math.round(mine.data.guild.power)}</b>
								<small>Puissance</small>
							</span>
							<span>
								<Crown size={16} />
								<b>{mine.data.guild.level}</b>
								<small>Niveau</small>
							</span>
						</div>
						<div className="guild-home-actions">
							<Button onClick={() => setSelectedGuildId(mine.data!.guild.id)}>
								<Eye size={16} /> Membres
							</Button>
							{["OWNER", "OFFICER"].includes(mine.data.role) && (
								<Button onClick={() => setInviteOpen(true)}>
									<Mail size={16} /> Inviter
								</Button>
							)}
							{mine.data.role === "OWNER" && (
								<button type="button" className="guild-danger-link" onClick={() => setConfirmAction({ type: "dissolve", guildName: mine.data!.guild.name })}>
									<Trash2 size={15} /> Dissoudre la guilde
								</button>
							)}
							{mine.data.role !== "OWNER" && (
								<button onClick={() => leave.mutate()} disabled={leave.isPending}>
									Quitter
								</button>
							)}
						</div>
					</Panel>

					<section className="guild-competition-board">
						<div className="guild-section-head">
							<div>
								<span className="eyebrow">CETTE SEMAINE</span>
								<h2>Progression de la guilde</h2>
								<p>
									Victoires, ventes et dons font avancer le score commun.
									{endsAt && <> Fin de la semaine {endsAt.toLocaleDateString("fr-FR", { weekday: "long", hour: "2-digit", minute: "2-digit" })}.</>}
								</p>
							</div>
							<div className="guild-score-total">
								<Trophy size={20} />
								<strong>{ownCompetition?.points.total ?? 0}</strong>
								<span>points</span>
							</div>
						</div>

						<div className="guild-score-grid">
							<article className="guild-score-card victory">
								<span>
									<Swords size={18} />
								</span>
								<div>
									<small>Victoires</small>
									<strong>{ownCompetition?.points.victory ?? 0} pts</strong>
									<p>{ownCompetition?.points.victoryCount ?? 0} combat(s) gagné(s) · +10 pts</p>
								</div>
							</article>
							<article className="guild-score-card sales">
								<span>
									<ShoppingBag size={18} />
								</span>
								<div>
									<small>Ventes</small>
									<strong>{ownCompetition?.points.sales ?? 0} pts</strong>
									<p>{ownCompetition?.points.saleCount ?? 0} carte(s) vendue(s) · +5 pts</p>
								</div>
							</article>
							<article className="guild-score-card community">
								<span>
									<Gift size={18} />
								</span>
								<div>
									<small>Communauté</small>
									<strong>{ownCompetition?.points.community ?? 0} pts</strong>
									<p>{ownCompetition?.points.communityCount ?? 0} souhait(s) exaucé(s) · +10 pts</p>
								</div>
							</article>
							<article className="guild-score-card quests">
								<span>
									<Sparkles size={18} />
								</span>
								<div>
									<small>Quêtes</small>
									<strong>{ownCompetition?.points.quests ?? 0} pts</strong>
									<p>Bonus des objectifs communs de la semaine.</p>
								</div>
							</article>
						</div>

						<div className="guild-weekly-quests">
							<div className="guild-subheading">
								<div>
									<Target size={17} />
									<div>
										<b>Objectifs communs</b>
										<small>Les mêmes objectifs pour toutes les guildes</small>
									</div>
								</div>
								<span>Guilde n°1 · 20 packs par membre</span>
							</div>
							<div className="guild-quest-grid">
								{ownCompetition?.quests.map((quest) => (
									<article key={quest.key} className={`guild-quest-card ${quest.completed ? "complete" : ""}`}>
										<div>
											<b>{quest.title}</b>
											<strong>+{quest.pointsReward} pts</strong>
										</div>
										<p>{quest.description}</p>
										<ProgressBar value={quest.progress} max={quest.target} />
										<small>
											{Math.min(quest.progress, quest.target)} / {quest.target}
											{quest.completed ? " · terminé" : ""}
										</small>
									</article>
								))}
								{ownCompetitionQuery.isPending && <p className="muted">Chargement des objectifs…</p>}
							</div>
						</div>
					</section>

					<section className="guild-wishlist">
						<div className="guild-section-head compact">
							<div>
								<span className="eyebrow">ENTRAIDE</span>
								<h2>Liste de souhaits</h2>
								<p>Ajoutez une carte à la liste. Si un membre en possède un exemplaire disponible, il peut vous l'offrir.</p>
							</div>
							<Button onClick={() => setWishlistOpen(true)}>
								<Heart size={16} /> Ajouter un souhait
							</Button>
						</div>
						<div className="guild-gift-rule">
							<Gift size={16} />
							<div>
								<b>{wishlist.data?.giftAvailableToday ? "Votre don du jour est disponible" : "Don du jour déjà utilisé"}</b>
								<span>1 carte offerte maximum par membre et par jour.</span>
							</div>
						</div>
						<div className="guild-wishlist-list">
							{wishlist.data?.items.map((wish) => (
								<article className="guild-wishlist-row" key={wish.id}>
									<div className="wishlist-card-thumb">
										{wish.definition.article.imageUrl ? <img src={wish.definition.article.imageUrl} alt="" /> : <Heart size={18} />}
									</div>
									<div className="wishlist-card-copy">
										<span>{wish.definition.rarity.replaceAll("_", " ")}</span>
										<b>{wish.definition.article.title}</b>
										<small>
											Demandée par @{wish.requester.username} · niv. {wish.requester.level}
										</small>
									</div>
									<div className="wishlist-power">PWR {wish.definition.power}</div>
									{wish.mine ? (
										<button className="wishlist-remove" title="Retirer le souhait" onClick={() => removeWish.mutate(wish.id)} disabled={removeWish.isPending}>
											<X size={16} />
										</button>
									) : (
										<Button disabled={!wish.canGift || giftWish.isPending} onClick={() => giftWish.mutate(wish.id)}>
											<Gift size={15} /> {wish.canGift ? "Offrir" : "Indisponible"}
										</Button>
									)}
								</article>
							))}
							{wishlist.isPending && <Panel>Chargement des souhaits…</Panel>}
							{wishlist.data?.items.length === 0 && (
								<Panel>
									<p className="muted">Aucune demande pour le moment.</p>
								</Panel>
							)}
							{giftWish.isError && <p className="form-error">{giftWish.error.message}</p>}
						</div>
					</section>
				</>
			)}

			<div className="guild-browser">
				<section>
					<div className="section-heading">
						<div>
							<span className="eyebrow">EXPLORER</span>
							<h2>Autres guildes</h2>
						</div>
						<span className="muted">
							{guilds.data?.length ?? 0} {(guilds.data?.length ?? 0) > 1 ? "guildes" : "guilde"}
						</span>
					</div>
					<div className="guild-grid compact">
						{guilds.data?.map((guild) => (
							<button
								type="button"
								className={`guild-card-button ${selectedGuildId === guild.id ? "active" : ""}`}
								key={guild.id}
								onClick={() => setSelectedGuildId(guild.id)}>
								<div className="guild-emblem">{guild.tag.slice(0, 2)}</div>
								<div className="guild-card-copy">
									<span>[{guild.tag}]</span>
									<h3>{guild.name}</h3>
									<p>{guild.description || "Guilde WikiCard"}</p>
									<small>Chef @{guild.owner.username}</small>
								</div>
								<div className="guild-card-numbers">
									<span>
										<Users size={14} /> {guild._count.members}
									</span>
									<span>
										<Shield size={14} /> {Math.round(guild.power)}
									</span>
								</div>
							</button>
						))}
					</div>
				</section>

				<aside className="guild-roster-panel">
					{!selectedGuildId && (
						<Panel>
							<p className="muted">Choisissez une guilde pour voir son équipe.</p>
						</Panel>
					)}
					{guildDetail.isPending && selectedGuildId && <Panel>Chargement de la guilde…</Panel>}
					{guildDetail.data && (
						<Panel>
							<div className="guild-roster-head">
								<div>
									<span className="eyebrow">[{guildDetail.data.tag}]</span>
									<h2>{guildDetail.data.name}</h2>
								</div>
								<div className="guild-roster-meta">
									<span>
										{guildDetail.data.members.length} {guildDetail.data.members.length > 1 ? "membres" : "membre"}
									</span>
									<b>{competition.data?.points.total ?? 0} pts semaine</b>
								</div>
							</div>
							<div className="guild-member-list">
								{guildDetail.data.members.map((member) => (
									<button type="button" key={member.id} title="Voir le profil" onClick={() => setSelectedMember(member.user.username)}>
										<GuildAvatar src={member.user.avatarUrl} label={member.user.username} />
										<div>
											<b>@{member.user.username}</b>
											<small>
												Niv. {member.user.level} · {member.role}
											</small>
										</div>
										<div className="guild-member-record">
											<Swords size={14} /> {member.user.wins}-{member.user.losses}
										</div>
										<Eye size={15} />
									</button>
								))}
							</div>
							{!isOwnGuild && (
								<p className="guild-private-note">
									Le profil public est accessible ici. Les decks et la collection détaillée restent réservés aux membres de la même guilde.
								</p>
							)}
						</Panel>
					)}
				</aside>
			</div>

			<Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Créer une guilde">
				<form
					className="stack-form"
					onSubmit={(event: FormEvent<HTMLFormElement>) => {
						event.preventDefault();
						create.mutate(new FormData(event.currentTarget));
					}}>
					<label>
						Nom
						<input name="name" required minLength={3} maxLength={40} />
					</label>
					<label>
						Tag
						<input name="tag" required minLength={2} maxLength={6} pattern="[A-Za-z0-9]+" placeholder="ATB" />
					</label>
					<label>
						Description
						<textarea name="description" maxLength={500} />
					</label>
					{create.isError && <p className="form-error">{create.error.message}</p>}
					<Button disabled={create.isPending}>Fonder la guilde</Button>
				</form>
			</Modal>

			<Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Inviter un joueur">
				<form
					className="stack-form"
					onSubmit={(event: FormEvent<HTMLFormElement>) => {
						event.preventDefault();
						invite.mutate(String(new FormData(event.currentTarget).get("username")).trim());
					}}>
					<label>
						Pseudo du joueur
						<input name="username" minLength={3} maxLength={24} required />
					</label>
					<p className="muted">Le joueur doit ne faire partie d'aucune autre guilde.</p>
					{invite.isError && <p className="form-error">{invite.error.message}</p>}
					<Button disabled={invite.isPending}>Envoyer l'invitation</Button>
				</form>
			</Modal>

			<Modal
				open={wishlistOpen}
				onClose={() => {
					setWishlistOpen(false);
					setWishSearch("");
				}}
				title="Ajouter un souhait"
				className="guild-wishlist-modal">
				<div className="wishlist-search">
					<label>
						<span>
							<Search size={15} /> Rechercher une carte
						</span>
						<input value={wishSearch} onChange={(event) => setWishSearch(event.target.value)} placeholder="Ex. Tour Eiffel, Ada Lovelace…" autoFocus />
					</label>
					<small>Entrez au moins 2 caractères. Le souhait est visible uniquement par les membres de votre guilde.</small>
				</div>
				<div className="wishlist-search-results">
					{wishlistCatalog.isFetching && <p className="muted">Recherche…</p>}
					{wishlistCatalog.data?.map((card) => (
						<button key={card.id} type="button" onClick={() => addWish.mutate(card.id)} disabled={addWish.isPending}>
							<span className="wishlist-card-thumb">{card.article.imageUrl ? <img src={card.article.imageUrl} alt="" /> : <Heart size={17} />}</span>
							<span>
								<b>{card.article.title}</b>
								<small>
									{card.rarity.replaceAll("_", " ")} · PWR {card.power}
								</small>
							</span>
							<Plus size={16} />
						</button>
					))}
					{wishSearch.trim().length >= 2 && !wishlistCatalog.isFetching && wishlistCatalog.data?.length === 0 && <p className="muted">Aucune carte trouvée.</p>}
				</div>
				{addWish.isError && <p className="form-error">{addWish.error.message}</p>}
			</Modal>

			<Modal
				open={Boolean(selectedMember) && !detailCard && !confirmAction}
				onClose={() => setSelectedMember(null)}
				title={selectedMember ? `Profil de @${selectedMember}` : "Membre"}
				className="guild-member-modal">
				{publicProfile.isPending && <p>Chargement du profil…</p>}
				{publicProfile.isError && <p className="form-error">{publicProfile.error.message}</p>}
				{publicProfile.data && (
					<div className="guild-member-dossier">
						<div className="guild-member-profile">
							<GuildAvatar src={publicProfile.data.avatarUrl} label={publicProfile.data.username} large />
							<div>
								<span className="eyebrow">{publicProfile.data.guildMemberships[0]?.role ?? publicProfile.data.role}</span>
								<h2>@{publicProfile.data.username}</h2>
								<p>
									Niveau {publicProfile.data.level} · {publicProfile.data.xp.toLocaleString("fr-FR")} XP
									{publicProfile.data.guildMemberships[0]
										? ` · [${publicProfile.data.guildMemberships[0].guild.tag}] ${publicProfile.data.guildMemberships[0].guild.name}`
										: ""}
								</p>
							</div>
							<div className="guild-member-kpis">
								<span>
									<b>{publicProfile.data.wins}</b>
									<small>Victoires</small>
								</span>
								<span>
									<b>{publicProfile.data.losses}</b>
									<small>Défaites</small>
								</span>
								<span>
									<b>{publicProfile.data.collection.discovered}</b>
									<small>Découvertes</small>
								</span>
								<span>
									<b>{publicProfile.data.collection.copies}</b>
									<small>Cartes</small>
								</span>
							</div>
						</div>

						<section className="guild-member-showcase">
							<div className="guild-dossier-title">
								<div>
									<span className="eyebrow">VITRINE</span>
									<h3>Cartes mises en avant</h3>
								</div>
								<span>{publicProfile.data.showcase.length}/5</span>
							</div>
							<div className="guild-member-showcase-grid">
								{Array.from({ length: 5 }).map((_, slotIndex) => {
									const slot = publicProfile.data.showcase.find((entry) => entry.slot === slotIndex);
									return slot ? (
										<div className="guild-member-showcase-slot" key={slot.id}>
											<span>#{slotIndex + 1}</span>
											<WikiCard card={slot.cardInstance.definition} compact onClick={() => setDetailCard(slot.cardInstance.definition)} />
										</div>
									) : (
										<div className="guild-member-showcase-empty" key={slotIndex}>
											<Sparkles size={18} />
											<small>Emplacement {slotIndex + 1}</small>
										</div>
									);
								})}
							</div>
						</section>

						{mine.data?.role === "OWNER" && isOwnGuild && selectedMembership && selectedMembership.role !== "OWNER" && (
							<section className="guild-member-owner-actions">
								<div>
									<span className="eyebrow">GESTION DU MEMBRE</span>
									<p>Ces actions sont réservées au chef de guilde.</p>
								</div>
								<div>
									<Button onClick={() => setConfirmAction({ type: "transfer", memberId: selectedMembership.id, username: selectedMembership.user.username })}>
										<Crown size={15} /> Nommer chef
									</Button>
									<button
										type="button"
										className="guild-danger-button"
										onClick={() => setConfirmAction({ type: "kick", memberId: selectedMembership.id, username: selectedMembership.user.username })}>
										<UserMinus size={15} /> Exclure
									</button>
								</div>
							</section>
						)}

						{isOwnGuild && memberDetail.isPending && <p className="muted">Chargement des détails de guilde…</p>}
						{isOwnGuild && memberDetail.data && (
							<>
								<section>
									<div className="guild-dossier-title">
										<h3>Decks</h3>
										<span>{memberDetail.data.decks.length}</span>
									</div>
									<div className="guild-deck-list">
										{memberDetail.data.decks.map((deck) => (
											<div key={deck.id} className="guild-deck-card">
												<div>
													<b>{deck.name}</b>
													{deck.active && <span>Actif</span>}
												</div>
												<div>
													{deck.cards.map((entry) => (
														<small key={entry.cardInstance.id}>
															{entry.slot + 1}. {entry.cardInstance.definition.article.title} · PWR {entry.cardInstance.definition.power}
														</small>
													))}
												</div>
											</div>
										))}
										{memberDetail.data.decks.length === 0 && <p className="muted">Aucun deck créé.</p>}
									</div>
								</section>

								<section>
									<div className="guild-dossier-title">
										<h3>Collection récente</h3>
										<span>{memberDetail.data.cards.total} cartes</span>
									</div>
									<div className="guild-card-gallery">
										{memberDetail.data.cards.items.map((card) => (
											<WikiCard key={card.id} card={card.definition} compact onClick={() => setDetailCard(card.definition)} />
										))}
									</div>
								</section>
							</>
						)}
					</div>
				)}
			</Modal>

			<Modal
				open={Boolean(confirmAction)}
				onClose={() => !confirmPending && setConfirmAction(null)}
				title={confirmAction?.type === "kick" ? "Exclure ce membre ?" : confirmAction?.type === "transfer" ? "Transférer la guilde ?" : "Dissoudre la guilde ?"}
				className="guild-confirm-modal">
				{confirmAction && (
					<div className="guild-confirm-content">
						<div className="guild-confirm-icon">
							<AlertTriangle size={22} />
						</div>
						<div>
							<h3>
								{confirmAction.type === "kick" && `Exclure @${confirmAction.username}`}
								{confirmAction.type === "transfer" && `Nommer @${confirmAction.username} chef`}
								{confirmAction.type === "dissolve" && `Dissoudre ${confirmAction.guildName}`}
							</h3>
							<p>
								{confirmAction.type === "kick" && "Le membre quittera immédiatement la guilde et ses souhaits en attente seront retirés."}
								{confirmAction.type === "transfer" && "Cette personne deviendra l'unique chef de la guilde. Vous serez conservé comme officier."}
								{confirmAction.type === "dissolve" &&
									"Tous les membres seront libérés de la guilde. Cette action désactive définitivement la guilde et ne peut pas être annulée depuis l'interface."}
							</p>
						</div>
						{confirmError && <p className="form-error">{confirmError.message}</p>}
						<div className="guild-confirm-actions">
							<button type="button" onClick={() => setConfirmAction(null)} disabled={confirmPending}>
								Annuler
							</button>
							<Button className={confirmAction.type === "transfer" ? "" : "guild-confirm-danger"} disabled={confirmPending} onClick={runConfirmedAction}>
								{confirmPending
									? "Traitement…"
									: confirmAction.type === "kick"
										? "Confirmer l'exclusion"
										: confirmAction.type === "transfer"
											? "Confirmer le transfert"
											: "Dissoudre définitivement"}
							</Button>
						</div>
					</div>
				)}
			</Modal>
			<CardDetailModal card={detailCard} onClose={() => setDetailCard(null)} contextLabel={selectedMember ? `Profil de @${selectedMember}` : "Profil joueur"} />
		</div>
	);
}
