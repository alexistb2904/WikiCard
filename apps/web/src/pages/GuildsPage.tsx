import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, Eye, Mail, Plus, Shield, Swords, Users, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import type { CardDefinition } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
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

export function GuildsPage() {
	const qc = useQueryClient();
	const [createOpen, setCreateOpen] = useState(false);
	const [inviteOpen, setInviteOpen] = useState(false);
	const [selectedGuildId, setSelectedGuildId] = useState<string | null>(null);
	const [selectedMember, setSelectedMember] = useState<string | null>(null);
	const guilds = useQuery({ queryKey: ["guilds"], queryFn: () => api<Guild[]>("/guilds") });
	const mine = useQuery({ queryKey: ["guild-me"], queryFn: () => api<Membership | null>("/guilds/me") });
	const invitations = useQuery({ queryKey: ["guild-invitations"], queryFn: () => api<Invitation[]>("/guild-invitations") });
	const guildDetail = useQuery({
		queryKey: ["guild-detail", selectedGuildId],
		queryFn: () => api<GuildDetail>(`/guilds/${selectedGuildId}`),
		enabled: Boolean(selectedGuildId),
	});
	const canInspectMembers = Boolean(mine.data?.guild.id && selectedGuildId === mine.data.guild.id);
	const memberDetail = useQuery({
		queryKey: ["guild-member-detail", selectedGuildId, selectedMember],
		queryFn: () => api<MemberDetail>(`/guilds/${selectedGuildId}/members/${encodeURIComponent(selectedMember!)}`),
		enabled: Boolean(selectedGuildId && selectedMember && canInspectMembers),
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

	return (
		<div className="page guilds-page guild-hall">
			<header className="page-header">
				<div>
					<span className="eyebrow">HALL DES GUILDES</span>
					<h1>Guildes</h1>
					<p>Créez un groupe, invitez vos amis et comparez vos collections. Un joueur ne peut appartenir qu’à une seule guilde.</p>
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
					<div className="section-heading"><div><span className="eyebrow">INVITATIONS</span><h2>On vous attend</h2></div></div>
					{invitations.data?.map((item) => (
						<Panel key={item.id} className="guild-invite">
							<div><b>[{item.guild.tag}] {item.guild.name}</b><small>Invitation de @{item.inviter.username}</small></div>
							<Button disabled={respond.isPending} onClick={() => respond.mutate({ id: item.id, accept: true })}>Rejoindre</Button>
							<button onClick={() => respond.mutate({ id: item.id, accept: false })}>Décliner</button>
						</Panel>
					))}
				</section>
			)}

			{mine.data && (
				<Panel className="my-guild-banner">
					<div className="guild-emblem large">{mine.data.guild.tag.slice(0, 2)}</div>
					<div className="my-guild-copy">
						<span className="eyebrow">VOTRE GUILDE · {mine.data.role}</span>
						<h2>[{mine.data.guild.tag}] {mine.data.guild.name}</h2>
						<p>{mine.data.guild.description || "Votre quartier général WikiCard."}</p>
					</div>
					<div className="my-guild-stats">
						<span><Shield size={16} /><b>{Math.round(mine.data.guild.power)}</b><small>Puissance</small></span>
						<span><Crown size={16} /><b>{mine.data.guild.level}</b><small>Niveau</small></span>
					</div>
					<div className="guild-home-actions">
						<Button onClick={() => setSelectedGuildId(mine.data!.guild.id)}><Eye size={16} /> Voir les membres</Button>
						{["OWNER", "OFFICER"].includes(mine.data.role) && <Button onClick={() => setInviteOpen(true)}><Mail size={16} /> Inviter</Button>}
						{mine.data.role !== "OWNER" && <button onClick={() => leave.mutate()} disabled={leave.isPending}>Quitter</button>}
					</div>
				</Panel>
			)}

			<div className="guild-browser">
				<section>
					<div className="section-heading">
						<div><span className="eyebrow">ANNUAIRE</span><h2>Les guildes</h2></div>
						<span className="muted">{guilds.data?.length ?? 0} groupe(s)</span>
					</div>
					<div className="guild-grid compact">
						{guilds.data?.map((guild) => (
							<button type="button" className={`guild-card-button ${selectedGuildId === guild.id ? "active" : ""}`} key={guild.id} onClick={() => setSelectedGuildId(guild.id)}>
								<div className="guild-emblem">{guild.tag.slice(0, 2)}</div>
								<div className="guild-card-copy">
									<span>[{guild.tag}]</span>
									<h3>{guild.name}</h3>
									<p>{guild.description || "Guilde WikiCard"}</p>
									<small>Chef @{guild.owner.username}</small>
								</div>
								<div className="guild-card-numbers">
									<span><Users size={14} /> {guild._count.members}</span>
									<span><Shield size={14} /> {Math.round(guild.power)}</span>
								</div>
							</button>
						))}
					</div>
				</section>

				<aside className="guild-roster-panel">
					{!selectedGuildId && <Panel><p className="muted">Choisissez une guilde pour voir son équipe.</p></Panel>}
					{guildDetail.isPending && selectedGuildId && <Panel>Chargement de la guilde…</Panel>}
					{guildDetail.data && (
						<Panel>
							<div className="guild-roster-head">
								<div><span className="eyebrow">[{guildDetail.data.tag}]</span><h2>{guildDetail.data.name}</h2></div>
								<span>{guildDetail.data.members.length} membres</span>
							</div>
							<div className="guild-member-list">
								{guildDetail.data.members.map((member) => (
									<button
										type="button"
										key={member.id}
										disabled={!canInspectMembers}
										title={canInspectMembers ? "Voir ses stats, decks et cartes" : "Rejoignez cette guilde pour inspecter ses collections"}
										onClick={() => canInspectMembers && setSelectedMember(member.user.username)}>
										<div className="guild-member-avatar">{member.user.username.slice(0, 1).toUpperCase()}</div>
										<div>
											<b>@{member.user.username}</b>
											<small>Niv. {member.user.level} · {member.role}</small>
										</div>
										<div className="guild-member-record"><Swords size={14} /> {member.user.wins}-{member.user.losses}</div>
										{canInspectMembers && <Eye size={15} />}
									</button>
								))}
							</div>
							{!canInspectMembers && <p className="guild-private-note">Les collections détaillées sont visibles entre membres d’une même guilde.</p>}
						</Panel>
					)}
				</aside>
			</div>

			<Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Créer une guilde">
				<form className="stack-form" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); create.mutate(new FormData(event.currentTarget)); }}>
					<label>Nom<input name="name" required minLength={3} maxLength={40} /></label>
					<label>Tag<input name="tag" required minLength={2} maxLength={6} pattern="[A-Za-z0-9]+" placeholder="ATB" /></label>
					<label>Description<textarea name="description" maxLength={500} /></label>
					{create.isError && <p className="form-error">{create.error.message}</p>}
					<Button disabled={create.isPending}>Fonder la guilde</Button>
				</form>
			</Modal>

			<Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Inviter un joueur">
				<form className="stack-form" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); invite.mutate(String(new FormData(event.currentTarget).get("username")).trim()); }}>
					<label>Pseudo du joueur<input name="username" minLength={3} maxLength={24} required /></label>
					<p className="muted">Le joueur doit ne faire partie d’aucune autre guilde.</p>
					{invite.isError && <p className="form-error">{invite.error.message}</p>}
					<Button disabled={invite.isPending}>Envoyer l’invitation</Button>
				</form>
			</Modal>

			<Modal
				open={Boolean(selectedMember)}
				onClose={() => setSelectedMember(null)}
				title={selectedMember ? `Dossier de @${selectedMember}` : "Membre"}
				className="guild-member-modal">
				{memberDetail.isPending && <p>Chargement du membre…</p>}
				{memberDetail.isError && <p className="form-error">{memberDetail.error.message}</p>}
				{memberDetail.data && (
					<div className="guild-member-dossier">
						<div className="guild-member-profile">
							<div className="guild-member-avatar big">{memberDetail.data.user.username.slice(0, 1).toUpperCase()}</div>
							<div><span className="eyebrow">{memberDetail.data.role}</span><h2>@{memberDetail.data.user.username}</h2><p>Niveau {memberDetail.data.user.level} · {memberDetail.data.user.xp.toLocaleString("fr-FR")} XP</p></div>
							<div className="guild-member-kpis">
								<span><b>{memberDetail.data.user.wins}</b><small>Victoires</small></span>
								<span><b>{memberDetail.data.user.losses}</b><small>Défaites</small></span>
								<span><b>{memberDetail.data.user.collection.discovered}</b><small>Découvertes</small></span>
								<span><b>{memberDetail.data.user.collection.copies}</b><small>Cartes</small></span>
							</div>
						</div>

						<section>
							<div className="guild-dossier-title"><h3>Decks</h3><span>{memberDetail.data.decks.length}</span></div>
							<div className="guild-deck-list">
								{memberDetail.data.decks.map((deck) => (
									<div key={deck.id} className="guild-deck-card">
										<div><b>{deck.name}</b>{deck.active && <span>Actif</span>}</div>
										<div>{deck.cards.map((entry) => <small key={entry.cardInstance.id}>{entry.slot + 1}. {entry.cardInstance.definition.article.title} · PWR {entry.cardInstance.definition.power}</small>)}</div>
									</div>
								))}
								{memberDetail.data.decks.length === 0 && <p className="muted">Aucun deck créé.</p>}
							</div>
						</section>

						<section>
							<div className="guild-dossier-title"><h3>Collection récente</h3><span>{memberDetail.data.cards.total} cartes</span></div>
							<div className="guild-card-gallery">
								{memberDetail.data.cards.items.map((card) => <WikiCard key={card.id} card={card.definition} compact />)}
							</div>
						</section>
					</div>
				)}
			</Modal>
		</div>
	);
}
