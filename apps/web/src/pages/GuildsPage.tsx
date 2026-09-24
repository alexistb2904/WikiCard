import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, Mail, Plus, Shield, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { Button, Modal, Panel } from "../components/ui";

interface Guild {
	id: string;
	name: string;
	tag: string;
	description: string | null;
	power: number;
	level: number;
	_count: { members: number };
}
interface Membership {
	id: string;
	role: "OWNER" | "OFFICER" | "MEMBER";
	guild: { id: string; name: string; tag: string };
}
interface Invitation {
	id: string;
	guild: { name: string; tag: string };
	inviter: { username: string };
}

export function GuildsPage() {
	const qc = useQueryClient();
	const [createOpen, setCreateOpen] = useState(false);
	const [inviteOpen, setInviteOpen] = useState(false);
	const guilds = useQuery({ queryKey: ["guilds"], queryFn: () => api<Guild[]>("/guilds") });
	const mine = useQuery({ queryKey: ["guild-me"], queryFn: () => api<Membership | null>("/guilds/me") });
	const invitations = useQuery({ queryKey: ["guild-invitations"], queryFn: () => api<Invitation[]>("/guild-invitations") });
	const refresh = async () => {
		await Promise.all([
			qc.invalidateQueries({ queryKey: ["guilds"] }),
			qc.invalidateQueries({ queryKey: ["guild-me"] }),
			qc.invalidateQueries({ queryKey: ["guild-invitations"] }),
		]);
	};
	const create = useMutation({
		mutationFn: (form: FormData) =>
			api("/guilds", { method: "POST", body: JSON.stringify({ name: form.get("name"), tag: form.get("tag"), description: form.get("description") }) }),
		onSuccess: async () => {
			setCreateOpen(false);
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
	const leave = useMutation({ mutationFn: () => api(`/guilds/${mine.data?.guild.id}/leave`, { method: "POST", body: JSON.stringify({}) }), onSuccess: refresh });
	return (
		<div className="page guilds-page">
			<header className="page-header">
				<div>
					<span className="eyebrow">COLLECTIF</span>
					<h1>Guildes</h1>
					<p>Rejoignez un groupe, partagez vos découvertes et progressez ensemble.</p>
				</div>
				{!mine.data && (
					<Button onClick={() => setCreateOpen(true)}>
						<Plus size={17} />
						Créer une guilde
					</Button>
				)}
			</header>
			{mine.data && (
				<Panel className="guild-home">
					<div className="guild-emblem">{mine.data.guild.tag.slice(0, 2)}</div>
					<div>
						<span className="eyebrow">VOTRE GUILDE · {mine.data.role}</span>
						<h2>{mine.data.guild.name}</h2>
					</div>
					<div className="guild-home-actions">
						{["OWNER", "OFFICER"].includes(mine.data.role) && (
							<Button onClick={() => setInviteOpen(true)}>
								<Mail size={16} />
								Inviter un joueur
							</Button>
						)}
						{mine.data.role !== "OWNER" && (
							<button onClick={() => leave.mutate()} disabled={leave.isPending}>
								Quitter la guilde
							</button>
						)}
					</div>
					{leave.isError && <p className="form-error">{leave.error.message}</p>}
				</Panel>
			)}
			{!mine.data && Boolean(invitations.data?.length) && (
				<section className="guild-invitations">
					<span className="eyebrow">INVITATIONS REÇUES</span>
					{invitations.data?.map((item) => (
						<Panel key={item.id} className="guild-invite">
							<div>
								<b>
									[{item.guild.tag}] {item.guild.name}
								</b>
								<small>Invitation de @{item.inviter.username}</small>
							</div>
							<Button disabled={respond.isPending} onClick={() => respond.mutate({ id: item.id, accept: true })}>
								Rejoindre
							</Button>
							<button onClick={() => respond.mutate({ id: item.id, accept: false })}>Décliner</button>
						</Panel>
					))}
					{respond.isError && <p className="form-error">{respond.error.message}</p>}
				</section>
			)}
			<div className="section-heading">
				<div>
					<span className="eyebrow">ANNUAIRE</span>
					<h2>Les guildes du jeu</h2>
				</div>
			</div>
			{guilds.isError && (
				<Panel>
					<p className="form-error">{guilds.error.message}</p>
				</Panel>
			)}
			<div className="guild-grid">
				{guilds.data?.map((guild) => (
					<Panel className="guild-card" key={guild.id}>
						<div className="guild-emblem">{guild.tag.slice(0, 2)}</div>
						<div>
							<span className="eyebrow">[{guild.tag}]</span>
							<h3>{guild.name}</h3>
							<p>{guild.description || "Guilde WikiCard"}</p>
						</div>
						<div className="guild-stats">
							<span>
								<Users />
								{guild._count.members}
							</span>
							<span>
								<Shield />
								{Math.round(guild.power)}
							</span>
							<span>
								<Crown />
								Niv. {guild.level}
							</span>
						</div>
					</Panel>
				))}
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
						<input name="tag" required minLength={2} maxLength={6} pattern="[A-Za-z0-9]+" />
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
					{invite.isError && <p className="form-error">{invite.error.message}</p>}
					<Button disabled={invite.isPending}>Envoyer l’invitation</Button>
				</form>
			</Modal>
		</div>
	);
}
