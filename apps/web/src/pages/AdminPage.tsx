import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	BookOpen,
	Coins,
	Database,
	Eye,
	Gavel,
	Gauge,
	Gift,
	Lock,
	LogOut,
	PackagePlus,
	RefreshCw,
	Search,
	Settings,
	ShieldAlert,
	ShoppingBag,
	Swords,
	Trash2,
	Unlock,
	UserCog,
	Users,
	Workflow,
	X,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, idempotencyKey } from "../lib/api";
import { Button, Modal, Panel } from "../components/ui";
import { WikiCard } from "../components/WikiCard";
import { BrandMark } from "../components/BrandMark";
import { AdminModerationPanel } from "../components/AdminModerationPanel";

type Section =
	| "dashboard"
	| "moderation"
	| "users"
	| "cards"
	| "wikipedia"
	| "guilds"
	| "rarities"
	| "settings"
	| "shop"
	| "economy"
	| "auctions"
	| "battles"
	| "jobs"
	| "audit"
	| "danger";
const sections: Array<[Section, string, typeof Gauge]> = [
	["dashboard", "Vue d’ensemble", Gauge],
	["moderation", "Modération", ShieldAlert],
	["users", "Joueurs", Users],
	["cards", "Cartes", BookOpen],
	["wikipedia", "Wikipédia", Search],
	["guilds", "Guildes", Users],
	["rarities", "Probabilités", Gauge],
	["settings", "Réglages", Settings],
	["shop", "Boutique", ShoppingBag],
	["economy", "Économie", Coins],
	["auctions", "Enchères", Gavel],
	["battles", "Combats", Swords],
	["jobs", "Tâches", Workflow],
	["audit", "Journal", ShieldAlert],
	["danger", "Dangerous", ShieldAlert],
];
const rarityNames: Record<string, string> = {
	BASIC: "Basique",
	COMMON: "Commune",
	ULTRA_COMMON: "Ultra commune",
	RARE: "Rare",
	ULTRA_RARE: "Ultra rare",
	LEGENDARY: "Légendaire",
	MYTHIC: "Mythique",
};
const endpoint: Record<Section, string> = {
	dashboard: "/admin/dashboard",
	moderation: "/admin/reports?limit=1",
	users: "/admin/users",
	cards: "/admin/cards",
	wikipedia: "/admin/wikipedia/status",
	guilds: "/admin/guilds",
	rarities: "/admin/settings",
	settings: "/admin/settings",
	shop: "/admin/shop",
	economy: "/admin/economy",
	auctions: "/admin/auctions",
	battles: "/admin/battles",
	jobs: "/admin/jobs",
	audit: "/admin/audit-logs",
	danger: "/admin/cards/purge-preview",
};
type Field = { name: string; label: string; value?: string; type?: string; options?: string[]; required?: boolean; placeholder?: string };
type Action = {
	title: string;
	path: string;
	method: "POST" | "PATCH" | "PUT" | "DELETE";
	fields: Field[];
	payload(form: FormData): Record<string, unknown>;
	danger?: boolean;
	description?: string;
};
const reason: Field = { name: "reason", label: "Motif (conservé dans le journal)", required: true };

export function AdminPage() {
	const [section, setSection] = useState<Section>("dashboard");
	const [search, setSearch] = useState("");
	const [page, setPage] = useState(1);
	const [action, setAction] = useState<Action | null>(null);
	const [selectedGuildId, setSelectedGuildId] = useState<string | null>(null);
	const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
	const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
	const [selectedAuctionId, setSelectedAuctionId] = useState<string | null>(null);
	const [selectedBattleId, setSelectedBattleId] = useState<string | null>(null);
	const [opsWindow, setOpsWindow] = useState<"1h" | "24h" | "7d">("24h");
	const [auctionStatus, setAuctionStatus] = useState("");
	const [battleStatus, setBattleStatus] = useState("");
	const [roleFilter, setRoleFilter] = useState("");
	const [statusFilter, setStatusFilter] = useState("");
	const [rarityFilter, setRarityFilter] = useState("");
	const [activeFilter, setActiveFilter] = useState("");
	const [notice, setNotice] = useState("");
	const [formError, setFormError] = useState("");
	const qc = useQueryClient();

	const params =
		section === "users"
			? `?page=${page}&limit=30${search ? `&q=${encodeURIComponent(search)}` : ""}${roleFilter ? `&role=${roleFilter}` : ""}${statusFilter ? `&status=${statusFilter}` : ""}`
			: section === "cards"
				? `?page=${page}&limit=30${search ? `&q=${encodeURIComponent(search)}` : ""}${rarityFilter ? `&rarity=${rarityFilter}` : ""}${activeFilter ? `&active=${activeFilter}` : ""}`
				: section === "economy"
					? `?window=${opsWindow}&limit=24`
					: section === "auctions"
						? `?page=${page}&limit=30${search.trim().length >= 2 ? `&q=${encodeURIComponent(search.trim())}` : ""}${auctionStatus ? `&status=${auctionStatus}` : ""}`
						: section === "battles"
							? `?page=${page}&limit=30${search.trim().length >= 2 ? `&q=${encodeURIComponent(search.trim())}` : ""}${battleStatus ? `&status=${battleStatus}` : ""}`
							: "";

	const query = useQuery({
		queryKey: ["admin", section, params],
		queryFn: () => api<any>(endpoint[section] + params),
		refetchInterval: section === "wikipedia" ? 4_000 : false,
		staleTime: section === "economy" || section === "auctions" || section === "battles" ? 10_000 : 0,
	});
	const userDetail = useQuery({
		queryKey: ["admin", "user-detail", selectedUserId],
		queryFn: () => api<any>(`/admin/users/${selectedUserId}`),
		enabled: Boolean(selectedUserId),
	});
	const cardDetail = useQuery({
		queryKey: ["admin", "card-detail", selectedCardId],
		queryFn: () => api<any>(`/admin/cards/${selectedCardId}`),
		enabled: Boolean(selectedCardId),
	});
	const auctionDetail = useQuery({
		queryKey: ["admin", "auction-detail", selectedAuctionId],
		queryFn: () => api<any>(`/admin/auctions/${selectedAuctionId}`),
		enabled: section === "auctions" && Boolean(selectedAuctionId),
		staleTime: 10_000,
	});
	const battleDetail = useQuery({
		queryKey: ["admin", "battle-detail", selectedBattleId],
		queryFn: () => api<any>(`/admin/battles/${selectedBattleId}`),
		enabled: section === "battles" && Boolean(selectedBattleId),
		staleTime: 10_000,
	});
	const members = useQuery({
		queryKey: ["admin", "guild-members", selectedGuildId],
		queryFn: () => api<Array<{ id: string; role: string; user: { username: string; level: number; status: string } }>>(`/admin/guilds/${selectedGuildId}/members`),
		enabled: section === "guilds" && Boolean(selectedGuildId),
	});

	const mutation = useMutation({
		mutationFn: ({ path, method, payload }: { path: string; method: string; payload: any }) => {
			if (path === "/admin/settings/serverCardSale") {
				return Promise.all([
					api("/admin/settings/serverCardSaleEnabled", { method, body: JSON.stringify({ value: payload.enabled, reason: payload.reason }) }),
					api("/admin/settings/serverCardSaleDiscountPercent", { method, body: JSON.stringify({ value: payload.discountPercent, reason: payload.reason }) }),
				]);
			}
			return api(path, { method, body: JSON.stringify(payload) });
		},
		onSuccess: async (_data, variables) => {
			if (variables.method === "DELETE" && variables.path.startsWith("/admin/cards/")) {
				setSelectedCardId(null);
				setPage(1);
			}
			setAction(null);
			setNotice(
				variables.path === "/admin/cards/purge"
					? "Catalogue de cartes purgé. Les articles Wikipédia sont conservés."
					: variables.path === "/admin/demo-pack/reset"
						? "Pack démo réinitialisé avec une nouvelle sélection de 5 cartes."
						: variables.path === "/admin/wikipedia/workers/pause"
							? "Tous les workers Wikipédia ont été mis en pause."
							: variables.path === "/admin/wikipedia/workers/resume"
								? "Les workers Wikipédia sont de nouveau autorisés à traiter la queue."
								: "Modification enregistrée et journalisée."
			);
			await qc.invalidateQueries({ queryKey: ["admin"] });
			if (
				variables.path === "/admin/settings/serverCardSale" ||
				["/admin/settings/serverCardSaleEnabled", "/admin/settings/serverCardSaleDiscountPercent"].includes(variables.path)
			)
				await qc.invalidateQueries({ queryKey: ["server-sale"] });
			if (variables.path === "/admin/demo-pack/reset") await qc.invalidateQueries({ queryKey: ["public-demo-pack"] });
		},
	});
	const stopScan = useMutation({
		mutationFn: (scanId: string) => api(`/admin/wikipedia/catalog-sync/${encodeURIComponent(scanId)}/stop`, { method: "POST" }),
		onSuccess: async () => {
			setNotice("Scan Wikipédia arrêté.");
			await qc.invalidateQueries({ queryKey: ["admin", "wikipedia"] });
		},
	});

	const open = (next: Action) => {
		mutation.reset();
		setNotice("");
		setFormError("");
		setAction(next);
	};
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!action) return;
		try {
			mutation.mutate({ path: action.path, method: action.method, payload: action.payload(new FormData(event.currentTarget)) });
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Valeur invalide.");
		}
	}

	const data = query.data;
	const rows: any[] = Array.isArray(data) ? data : (data?.items ?? []);
	const label = sections.find(([key]) => key === section)?.[1];

	const editUser = (u: any) =>
		open({
			title: `Compte · @${u.username}`,
			path: `/admin/users/${u.id}`,
			method: "PATCH",
			description: "Modifie les données principales du compte. L’action apparaît dans le journal administrateur.",
			fields: [
				{ name: "username", label: "Pseudo", value: u.username, required: true },
				{ name: "email", label: "E-mail", value: u.email, type: "email", required: true },
				{ name: "avatarUrl", label: "URL avatar", value: u.avatarUrl ?? "" },
				{ name: "role", label: "Rôle", value: u.role, options: ["USER", "VIP", "ADMIN"] },
				{ name: "status", label: "Statut", value: u.status, options: ["ACTIVE", "SUSPENDED", "BANNED"] },
				reason,
			],
			payload: (form) => ({
				username: form.get("username"),
				email: form.get("email"),
				avatarUrl: form.get("avatarUrl") || null,
				role: form.get("role"),
				status: form.get("status"),
				reason: form.get("reason"),
			}),
		});

	const creditsUser = (u: any) =>
		open({
			title: `Crédits · @${u.username}`,
			path: `/admin/users/${u.id}/credits`,
			method: "POST",
			fields: [{ name: "amount", label: "Montant signé (+ ou −)", type: "number", required: true }, reason],
			payload: (form) => ({ amount: String(form.get("amount")), reason: form.get("reason"), idempotencyKey: idempotencyKey() }),
		});

	return (
		<div className="page admin-page admin-control-center">
			<header className="page-header admin-hero">
				<div>
					<span className="eyebrow">CONTROL CENTER / AUDIT ENABLED</span>
					<h1>Administration</h1>
					<p>Joueurs, inventaires, catalogue, économie et opérations sensibles dans une seule console.</p>
				</div>
				<button className="admin-refresh" onClick={() => query.refetch()} aria-label="Actualiser">
					<RefreshCw size={18} />
				</button>
			</header>

			<div className="admin-layout">
				<nav className="admin-nav" aria-label="Sections d’administration">
					<div className="admin-nav-title">
						<BrandMark compact />
						<div>
							<b>CONTROL</b>
							<small>WIKICARD OPS</small>
						</div>
					</div>
					{sections.map(([key, title, Icon]) => (
						<button
							key={key}
							className={section === key ? "active" : ""}
							onClick={() => {
								setSection(key);
								setPage(1);
								setSearch("");
								setNotice("");
								setSelectedUserId(null);
								setSelectedCardId(null);
								setSelectedAuctionId(null);
								setSelectedBattleId(null);
							}}>
							<Icon size={17} />
							{title}
						</button>
					))}
				</nav>

				<div className="admin-content">
					<div className="admin-section-head">
						<div>
							<span className="eyebrow">WIKICARD / ADMIN</span>
							<h2>{label}</h2>
						</div>
						{(section === "users" || section === "cards" || section === "auctions" || section === "battles") && (
							<label className="admin-search">
								<Search size={16} />
								<input
									aria-label="Rechercher"
									placeholder={
										section === "users"
											? "Pseudo ou e-mail"
											: section === "cards"
												? "Titre de carte"
												: section === "auctions"
													? "ID, carte ou joueur (2+ car.)"
													: "ID ou joueur (2+ car.)"
									}
									value={search}
									onChange={(event) => {
										setSearch(event.target.value);
										setPage(1);
									}}
								/>
							</label>
						)}
					</div>

					{section === "users" && (
						<div className="admin-filter-rail">
							<label>
								Rôle
								<select
									value={roleFilter}
									onChange={(event) => {
										setRoleFilter(event.target.value);
										setPage(1);
									}}>
									<option value="">Tous</option>
									<option>USER</option>
									<option>VIP</option>
									<option>ADMIN</option>
								</select>
							</label>
							<label>
								Statut
								<select
									value={statusFilter}
									onChange={(event) => {
										setStatusFilter(event.target.value);
										setPage(1);
									}}>
									<option value="">Tous</option>
									<option>ACTIVE</option>
									<option>SUSPENDED</option>
									<option>BANNED</option>
									<option>DELETED</option>
								</select>
							</label>
						</div>
					)}
					{section === "cards" && (
						<div className="admin-filter-rail">
							<label>
								Rareté
								<select
									value={rarityFilter}
									onChange={(event) => {
										setRarityFilter(event.target.value);
										setPage(1);
									}}>
									<option value="">Toutes</option>
									{Object.keys(rarityNames).map((rarity) => (
										<option key={rarity} value={rarity}>
											{rarityNames[rarity]}
										</option>
									))}
								</select>
							</label>
							<label>
								Catalogue
								<select
									value={activeFilter}
									onChange={(event) => {
										setActiveFilter(event.target.value);
										setPage(1);
									}}>
									<option value="">Tout</option>
									<option value="true">Actives</option>
									<option value="false">Masquées</option>
								</select>
							</label>
						</div>
					)}
					{section === "auctions" && (
						<div className="admin-filter-rail">
							<label>
								Statut enchère
								<select
									value={auctionStatus}
									onChange={(event) => {
										setAuctionStatus(event.target.value);
										setPage(1);
									}}>
									<option value="">Tous</option>
									<option value="ACTIVE">Actives</option>
									<option value="SETTLED">Réglées</option>
									<option value="CANCELLED">Annulées</option>
									<option value="ENDED">Terminées</option>
								</select>
							</label>
						</div>
					)}
					{section === "battles" && (
						<div className="admin-filter-rail">
							<label>
								Statut combat
								<select
									value={battleStatus}
									onChange={(event) => {
										setBattleStatus(event.target.value);
										setPage(1);
									}}>
									<option value="">Tous</option>
									<option value="PENDING">En attente</option>
									<option value="ACCEPTED">Acceptés</option>
									<option value="ACTIVE">En cours</option>
									<option value="COMPLETED">Terminés</option>
									<option value="CANCELLED">Annulés</option>
									<option value="FORFEITED">Forfaits</option>
								</select>
							</label>
						</div>
					)}

					{notice && (
						<p className="admin-notice" role="status">
							{notice}
						</p>
					)}
					{query.isPending && <Panel>Chargement…</Panel>}
					{query.isError && (
						<Panel>
							<p className="form-error" role="alert">
								{query.error.message}
							</p>
							<Button onClick={() => query.refetch()}>Réessayer</Button>
						</Panel>
					)}

					{!query.isPending && !query.isError && (
						<>
							{section === "dashboard" && <Dashboard data={data} />}
							{section === "moderation" && (
								<AdminModerationPanel
									onOpenUser={(id) => {
										setSelectedUserId(id);
										setSelectedCardId(null);
										setSection("users");
									}}
									onOpenCard={(id) => {
										setSelectedCardId(id);
										setSelectedUserId(null);
										setSection("cards");
									}}
								/>
							)}
							{section === "users" && (
								<div className={`admin-master-detail ${selectedUserId ? "has-detail" : ""}`}>
									<div>
										<div className="admin-list">
											{rows.map((u) => (
												<Panel className={`admin-item admin-user-row ${selectedUserId === u.id ? "selected" : ""}`} key={u.id}>
													<button className="admin-row-open" onClick={() => setSelectedUserId(u.id)} aria-label={`Ouvrir @${u.username}`}>
														<span className="admin-avatar">{u.username.slice(0, 1).toUpperCase()}</span>
														<div className="admin-item-main">
															<b>@{u.username}</b>
															<small>
																{u.email} · niv. {u.level} · {u._count?.cards ?? 0} cartes · {u._count?.decks ?? 0} decks
															</small>
														</div>
													</button>
													<span className={`admin-tag status-${String(u.status).toLowerCase()}`}>{u.status}</span>
													<span className="admin-tag">{u.role}</span>
													<strong>{u.wallet?.balance ?? 0} C</strong>
													<div className="admin-item-actions">
														<button onClick={() => setSelectedUserId(u.id)}>
															<Eye size={14} /> Ouvrir
														</button>
														{u.status !== "DELETED" && (
															<>
																<button onClick={() => editUser(u)}>
																	<UserCog size={14} /> Compte
																</button>
																<button onClick={() => creditsUser(u)}>
																	<Coins size={14} /> Crédits
																</button>
															</>
														)}
													</div>
												</Panel>
											))}
										</div>
										<Pagination page={page} total={data.total} onChange={setPage} />
									</div>
									{selectedUserId && (
										<UserInspector
											data={userDetail.data}
											loading={userDetail.isPending}
											error={userDetail.error}
											onClose={() => setSelectedUserId(null)}
											open={open}
											onSelectCard={(id) => {
												setSelectedCardId(id);
												setSection("cards");
											}}
										/>
									)}
								</div>
							)}

							{section === "cards" && (
								<div className={`admin-card-workspace ${selectedCardId ? "has-detail" : ""}`}>
									<div className="admin-card-catalogue">
										<div className="admin-card-catalogue-head">
											<div>
												<span className="eyebrow">CATALOGUE / {data.total ?? 0} CARTES</span>
												<h3>Bibliothèque de cartes</h3>
												<p>
													Prévisualisez, modifiez ou supprimez une définition. La suppression conserve l’article Wikipédia pour permettre une future
													régénération.
												</p>
											</div>
											<span className="admin-card-count">{rows.length} affichées</span>
										</div>
										<div className="admin-card-grid">
											{rows.map((c) => (
												<article className={`admin-card-tile ${selectedCardId === c.id ? "selected" : ""}`} key={c.id}>
													<div className="admin-card-preview">
														<WikiCard card={c} compact onClick={() => setSelectedCardId(c.id)} />
													</div>
													<div className="admin-card-tile-meta">
														<div>
															<span>{rarityNames[c.rarity]}</span>
															<b>{c.article.title}</b>
															<small>
																{c._count?.instances ?? 0} exemplaires · {c._count?.packCards ?? 0} drops
															</small>
														</div>
														<strong>PWR {c.power}</strong>
													</div>
													<div className="admin-card-tile-actions">
														<button onClick={() => setSelectedCardId(c.id)}>
															<Eye size={14} /> Détails
														</button>
														<button onClick={() => open(cardEditAction(c))}>
															<Settings size={14} /> Modifier
														</button>
														<button
															className="danger"
															onClick={() =>
																open({
																	title: `Supprimer ${c.article.title}`,
																	path: `/admin/cards/${c.id}`,
																	method: "DELETE",
																	danger: true,
																	description:
																		"Suppression définitive de la définition et de ses exemplaires. Les slots de decks, enchères et références de packs liés à cette carte seront supprimés. L’article Wikipédia reste conservé.",
																	fields: [{ name: "confirm", label: `Tapez exactement « ${c.article.title} »`, required: true }, reason],
																	payload: (form) => ({ confirm: form.get("confirm"), reason: form.get("reason") }),
																})
															}>
															<Trash2 size={14} /> Supprimer
														</button>
													</div>
												</article>
											))}
										</div>
										{!rows.length && (
											<div className="admin-card-empty">
												<BookOpen size={22} />
												<b>Aucune carte</b>
												<span>Le catalogue ne contient aucune définition pour ces filtres.</span>
											</div>
										)}
										<Pagination page={page} total={data.total} onChange={setPage} />
									</div>
									{selectedCardId && (
										<CardInspector
											data={cardDetail.data}
											loading={cardDetail.isPending}
											error={cardDetail.error}
											onClose={() => setSelectedCardId(null)}
											open={open}
											onSelectUser={(id) => {
												setSelectedUserId(id);
												setSection("users");
											}}
										/>
									)}
								</div>
							)}

							{section === "wikipedia" && (
								<>
									<Panel className={`admin-feature wiki-worker-control ${data.workers?.paused ? "is-paused" : ""}`}>
										<ShieldAlert />
										<div>
											<h3>Workers Wikipédia</h3>
											<p>
												{data.workers?.paused ? "Traitement global en pause." : "Traitement autorisé."}{" "}
												{data.workers?.active ?? 0} actif · {data.workers?.waiting ?? 0} en attente · {data.workers?.delayed ?? 0} différé
											</p>
										</div>
										{data.workers?.paused ? (
											<Button
												onClick={() =>
													open({
														title: "Relancer les workers Wikipédia",
														path: "/admin/wikipedia/workers/resume",
														method: "POST",
														description: "La queue Wikipédia reprendra les tâches en attente et les planifications automatiques.",
														fields: [reason],
														payload: (form) => ({ reason: form.get("reason") }),
													})
												}>
												RELANCER LES WORKERS
											</Button>
										) : (
											<button
												type="button"
												className="admin-stop-scan"
												onClick={() =>
													open({
														title: "Arrêter tous les workers Wikipédia",
														path: "/admin/wikipedia/workers/pause",
														method: "POST",
														danger: true,
														description:
															"Met la queue BullMQ Wikipédia en pause globalement, annule le scan actif et demande aux hydratations déjà en cours de s’arrêter proprement.",
														fields: [reason],
														payload: (form) => ({ reason: form.get("reason") }),
													})
												}>
												ARRÊTER TOUS LES WORKERS
											</button>
										)}
									</Panel>
									<Panel className="admin-feature">
										<BookOpen />
										<div>
											<h3>Alimenter le catalogue</h3>
											<p>
												Scan durable de Wikipédia FR : articles décrits, images facultatives, validation finale puis hydratation limitée pour respecter
												Wikimedia.
											</p>
										</div>
										{data.scan ? (
											<button type="button" className="admin-stop-scan" disabled={stopScan.isPending} onClick={() => stopScan.mutate(data.scan.scanId)}>
												{stopScan.isPending ? "ARRÊT…" : "ARRÊTER LE SCAN"}
											</button>
										) : (
											<Button
												onClick={() =>
													open({
														title: "Lancer un scan Wikipédia",
														path: "/admin/wikipedia/catalog-sync",
														method: "POST",
														fields: [],
														payload: () => ({}),
													})
												}>
												LANCER LE SCAN
											</Button>
										)}
									</Panel>
									{stopScan.isError && <p className="form-error">{stopScan.error.message}</p>}
									<WikipediaOperations
										data={data}
										onRetry={(job) =>
											open({
												title: `Relancer ${job.name}`,
												path: `/admin/jobs/wikipedia/${encodeURIComponent(job.id)}/retry`,
												method: "POST",
												fields: [reason],
												payload: (form) => ({ reason: form.get("reason") }),
											})
										}
									/>
									<WikipediaSearch
										onHydrate={(title) =>
											open({ title: `Créer « ${title} »`, path: "/admin/wikipedia/hydrate", method: "POST", fields: [], payload: () => ({ title }) })
										}
									/>
								</>
							)}

							{section === "guilds" && (
								<>
									<SimpleRows
										rows={rows}
										render={(g) => (
											<>
												<div className="admin-item-main">
													<b>
														[{g.tag}] {g.name}
													</b>
													<small>
														Chef : @{g.owner.username} · {g._count?.members ?? 0} membres
													</small>
												</div>
												<span className="admin-tag">{g.active ? "Active" : "Désactivée"}</span>
												<button onClick={() => setSelectedGuildId(g.id)}>Membres</button>
												<button
													onClick={() =>
														open({
															title: `Gérer ${g.name}`,
															path: `/admin/guilds/${g.id}`,
															method: "PATCH",
															fields: [
																{ name: "name", label: "Nom", value: g.name, required: true },
																{ name: "description", label: "Description", value: g.description ?? "" },
																{ name: "active", label: "Statut", value: String(g.active), options: ["true", "false"] },
																reason,
															],
															payload: (form) => ({
																name: form.get("name"),
																description: form.get("description"),
																active: form.get("active") === "true",
																reason: form.get("reason"),
															}),
														})
													}>
													Gérer
												</button>
											</>
										)}
									/>
									{selectedGuildId && (
										<Panel className="admin-members">
											<h3>Membres de {rows.find((g) => g.id === selectedGuildId)?.name}</h3>
											{members.isPending && <p>Chargement…</p>}
											{members.isError && <p className="form-error">{members.error.message}</p>}
											{members.data?.map((member) => (
												<div className="admin-member" key={member.id}>
													<div>
														<b>@{member.user.username}</b>
														<small>
															Niveau {member.user.level} · {member.role}
														</small>
													</div>
													{member.role !== "OWNER" && (
														<>
															<button
																onClick={() =>
																	open({
																		title: `Rôle de @${member.user.username}`,
																		path: `/admin/guilds/${selectedGuildId}/members/${member.id}`,
																		method: "PATCH",
																		fields: [{ name: "role", label: "Rôle", value: member.role, options: ["MEMBER", "OFFICER"] }, reason],
																		payload: (form) => ({ role: form.get("role"), reason: form.get("reason") }),
																	})
																}>
																Rôle
															</button>
															<button
																onClick={() =>
																	open({
																		title: `Nommer @${member.user.username} chef`,
																		path: `/admin/guilds/${selectedGuildId}/transfer`,
																		method: "POST",
																		fields: [reason],
																		payload: (form) => ({ memberId: member.id, reason: form.get("reason") }),
																	})
																}>
																Nommer chef
															</button>
															<button
																onClick={() =>
																	open({
																		title: `Retirer @${member.user.username}`,
																		path: `/admin/guilds/${selectedGuildId}/members/${member.id}`,
																		method: "DELETE",
																		fields: [reason],
																		payload: (form) => ({ reason: form.get("reason") }),
																	})
																}>
																Retirer
															</button>
														</>
													)}
												</div>
											))}
										</Panel>
									)}
								</>
							)}

							{section === "rarities" && (
								<Panel>
									<h3>Probabilités de tirage</h3>
									<p className="muted">La somme doit être égale à 100 %. La sélection retombe sur la rareté disponible la plus proche lorsqu’un pool est vide.</p>
									<form
										className="admin-rate-form"
										onSubmit={(event) => {
											event.preventDefault();
											const form = new FormData(event.currentTarget);
											mutation.mutate({
												path: "/admin/rarities",
												method: "PUT",
												payload: {
													rates: Object.fromEntries(data.rarities.map((row: any) => [row.rarity, Number(form.get(row.rarity))])),
													reason: form.get("reason"),
												},
											});
										}}>
										<div className="admin-rate-grid">
											{data.rarities?.map((row: any) => (
												<label key={row.rarity}>
													{rarityNames[row.rarity]}
													<input name={row.rarity} type="number" min="0" max="100" step="0.01" defaultValue={row.dropRate} required />
													<span>% · {data.catalogAvailability?.[row.rarity] ?? 0} cartes actives</span>
												</label>
											))}
										</div>
										<label className="admin-field">
											Motif
											<input name="reason" minLength={5} required />
										</label>
										{mutation.isError && <p className="form-error">{mutation.error.message}</p>}
										<Button disabled={mutation.isPending}>Enregistrer</Button>
									</form>
								</Panel>
							)}
							{section === "settings" && (
								<div className="admin-settings-stack">
									<Panel className="admin-pack-rules">
										<div className="admin-pack-rules-head">
											<div>
												<span className="eyebrow">LANDING / PACK DÉMO</span>
												<h3>Opening de démonstration</h3>
												<p>
													Le hero public utilise cette sélection de 5 cartes mythiques. Réinitialisez-la pour tirer immédiatement une nouvelle sélection.
												</p>
											</div>
											<RefreshCw size={24} />
										</div>
										{data.demoPack ? (
											<p className="muted">Sélection actuelle : {data.demoPack.cards.map((card: any) => card.title).join(" · ")}</p>
										) : (
											<p className="muted">La sélection actuelle n’a pas pu être chargée.</p>
										)}
										<Button
											onClick={() =>
												open({
													title: "Réinitialiser le pack démo",
													path: "/admin/demo-pack/reset",
													method: "POST",
													description: "Une nouvelle sélection de 5 cartes mythiques remplacera immédiatement celle affichée sur la landing page.",
													fields: [reason],
													payload: (form) => ({ reason: form.get("reason") }),
												})
											}>
											<RefreshCw size={16} /> Réinitialiser les cartes du pack démo
										</Button>
									</Panel>
									<Panel className="admin-pack-rules">
										<div className="admin-pack-rules-head">
											<div>
												<span className="eyebrow">PACKS / PAR GRADE</span>
												<h3>Distribution automatique</h3>
												<p>Définissez la réserve maximale et le temps nécessaire pour générer un pack pour chaque grade.</p>
											</div>
											<PackagePlus size={24} />
										</div>
										<form
											onSubmit={(event) => {
												event.preventDefault();
												const form = new FormData(event.currentTarget);
												const value = Object.fromEntries(
													["USER", "VIP", "ADMIN"].map((role) => [
														role,
														{
															maxPacks: Number(form.get(`${role}.maxPacks`)),
															packEveryMinutes: Number(form.get(`${role}.packEveryMinutes`)),
														},
													])
												);
												mutation.mutate({ path: "/admin/settings/packRulesByRole", method: "PUT", payload: { value, reason: form.get("reason") } });
											}}>
											<div className="admin-pack-rule-grid">
												{(["USER", "VIP", "ADMIN"] as const).map((role) => {
													const current = data.effectiveGame?.packRulesByRole?.[role] ?? { maxPacks: 20, packEveryMinutes: 0.5 };
													return (
														<section key={role}>
															<div>
																<span className={`admin-grade grade-${role.toLowerCase()}`}>{role === "USER" ? "Standard" : role}</span>
																<small>{role === "ADMIN" ? "Administrateurs" : role === "VIP" ? "Joueurs VIP" : "Joueurs classiques"}</small>
															</div>
															<label>
																Maximum de packs
																<input
																	name={`${role}.maxPacks`}
																	type="number"
																	min="1"
																	max="1000"
																	step="1"
																	defaultValue={current.maxPacks}
																	required
																/>
															</label>
															<label>
																1 pack toutes les
																<input
																	name={`${role}.packEveryMinutes`}
																	type="number"
																	min="0.05"
																	max="10080"
																	step="0.05"
																	defaultValue={current.packEveryMinutes}
																	required
																/>
																<span>minutes</span>
															</label>
														</section>
													);
												})}
											</div>
											<label className="admin-field">
												Motif
												<input name="reason" minLength={5} required placeholder="Ex. équilibrage de la progression" />
											</label>
											{mutation.isError && <p className="form-error">{mutation.error.message}</p>}
											<Button disabled={mutation.isPending}>Enregistrer les règles de packs</Button>
										</form>
									</Panel>
									<Panel className="admin-pack-rules admin-server-sale-rules">
										<div className="admin-pack-rules-head">
											<div>
												<span className="eyebrow">ÉCONOMIE / VENTE DIRECTE</span>
												<h3>Vente au serveur</h3>
												<p>
													Le serveur rachète un exemplaire libre après application de la décote configurée. La carte quitte définitivement la collection
													et le paiement est journalisé.
												</p>
											</div>
											<Coins size={24} />
										</div>
										<form
											onSubmit={(event) => {
												event.preventDefault();
												const form = new FormData(event.currentTarget);
												mutation.mutate({
													path: "/admin/settings/serverCardSale",
													method: "PUT",
													payload: {
														enabled: form.get("enabled") === "on",
														discountPercent: Number(form.get("discountPercent")),
														reason: form.get("reason"),
													},
												});
											}}>
											<label className="admin-server-sale-switch">
												<input
													name="enabled"
													type="checkbox"
													defaultChecked={data.effectiveGame?.serverCardSaleEnabled ?? true}
													key={String(data.effectiveGame?.serverCardSaleEnabled ?? true)}
												/>
												<span>Autoriser la vente au serveur</span>
											</label>
											<label className="admin-field">
												Décote appliquée
												<input
													name="discountPercent"
													type="number"
													min="0"
													max="99"
													step="1"
													defaultValue={data.effectiveGame?.serverCardSaleDiscountPercent ?? 80}
													required
												/>
												<span>Pour 80 %, le serveur verse 20 % de la cote (minimum 1 C).</span>
											</label>
											<label className="admin-field">
												Motif
												<input name="reason" minLength={5} required placeholder="Ex. ouverture temporaire de la vente" />
											</label>
											{mutation.isError && <p className="form-error">{mutation.error.message}</p>}
											<Button disabled={mutation.isPending}>Enregistrer les règles de vente</Button>
										</form>
									</Panel>
									<Panel className="admin-pack-rules admin-recycle-rules">
										<div className="admin-pack-rules-head">
											<div>
												<span className="eyebrow">ÉCONOMIE / POUBELLE</span>
												<h3>Recyclage des cartes</h3>
												<p>
													La récompense utilise ATK + DEF + PWR : minimum + partie entière du total divisée par le diviseur, puis plafonnée. Les valeurs
													restent bornées côté serveur.
												</p>
											</div>
											<Trash2 size={24} />
										</div>
										<form
											onSubmit={(event) => {
												event.preventDefault();
												const form = new FormData(event.currentTarget);
												mutation.mutate({
													path: "/admin/settings/recycleRewards",
													method: "PUT",
													payload: {
														value: {
															minCredits: Number(form.get("minCredits")),
															maxCredits: Number(form.get("maxCredits")),
															statDivisor: Number(form.get("statDivisor")),
														},
														reason: form.get("reason"),
													},
												});
											}}>
											<div className="admin-pack-rule-grid">
												<section>
													<label>
														Crédits minimum
														<input
															name="minCredits"
															type="number"
															min="1"
															max="50"
															step="1"
															defaultValue={data.effectiveGame?.recycleRewards?.minCredits ?? 1}
															required
														/>
														<span>garantis par carte</span>
													</label>
												</section>
												<section>
													<label>
														Crédits maximum
														<input
															name="maxCredits"
															type="number"
															min="1"
															max="100"
															step="1"
															defaultValue={data.effectiveGame?.recycleRewards?.maxCredits ?? 10}
															required
														/>
														<span>plafond absolu</span>
													</label>
												</section>
												<section>
													<label>
														Diviseur des stats
														<input
															name="statDivisor"
															type="number"
															min="250"
															max="100000"
															step="50"
															defaultValue={data.effectiveGame?.recycleRewards?.statDivisor ?? 3000}
															required
														/>
														<span>plus il est haut, moins la carte rapporte</span>
													</label>
												</section>
											</div>
											<p className="muted">
												Exemple par défaut : une carte totalisant 15 000 points de stats rapporte 6 C. Même une carte à 30 000 points reste plafonnée à 10
												C.
											</p>
											<label className="admin-field">
												Motif
												<input name="reason" minLength={5} required placeholder="Ex. ajustement de l’économie de recyclage" />
											</label>
											{mutation.isError && <p className="form-error">{mutation.error.message}</p>}
											<Button disabled={mutation.isPending}>Enregistrer les règles de poubelle</Button>
										</form>
									</Panel>
									<Panel className="admin-advanced-settings">
										<div className="admin-pack-rules-head">
											<div>
												<span className="eyebrow">AVANCÉ</span>
												<h3>Configuration brute</h3>
												<p>Paramètres techniques stockés en base. Utilisez l’éditeur JSON uniquement pour les réglages non couverts ci-dessus.</p>
											</div>
											<Settings size={22} />
										</div>
										<SimpleRows
											rows={(data.game ?? []).filter(
												(item: any) =>
													!["packRulesByRole", "shopCatalog", "recycleRewards", "serverCardSaleEnabled", "serverCardSaleDiscountPercent"].includes(
														item.key
													)
											)}
											render={(item) => (
												<>
													<div className="admin-item-main">
														<b>{item.key}</b>
														<small>
															{JSON.stringify(item.value)} · version {item.version}
														</small>
													</div>
													<button
														onClick={() =>
															open({
																title: `Modifier ${item.key}`,
																path: `/admin/settings/${encodeURIComponent(item.key)}`,
																method: "PUT",
																fields: [{ name: "value", label: "Valeur JSON", value: JSON.stringify(item.value), required: true }, reason],
																payload: (form) => ({ value: JSON.parse(String(form.get("value"))), reason: form.get("reason") }),
															})
														}>
														Modifier
													</button>
												</>
											)}
										/>
									</Panel>
								</div>
							)}
							{section === "shop" && (
								<ShopAdmin
									data={data}
									pending={mutation.isPending}
									error={mutation.isError ? mutation.error.message : undefined}
									onSave={(catalog, reason) => mutation.mutate({ path: "/admin/shop", method: "PUT", payload: { catalog, reason } })}
								/>
							)}
							{section === "economy" && (
								<EconomyOps
									data={data}
									range={opsWindow}
									onWindowChange={setOpsWindow}
									onOpenUser={(id) => {
										setSelectedUserId(id);
										setSection("users");
									}}
								/>
							)}
							{section === "jobs" && (
								<Jobs
									data={data}
									onRetry={(job) =>
										open({
											title: `Relancer ${job.name}`,
											path: `/admin/jobs/${job.queue}/${encodeURIComponent(job.id)}/retry`,
											method: "POST",
											fields: [reason],
											payload: (form) => ({ reason: form.get("reason") }),
										})
									}
								/>
							)}
							{section === "auctions" && (
								<AuctionOps
									data={data}
									page={page}
									onPageChange={setPage}
									selectedId={selectedAuctionId}
									onSelect={setSelectedAuctionId}
									detail={auctionDetail.data}
									detailLoading={auctionDetail.isPending}
									detailError={auctionDetail.isError ? auctionDetail.error.message : undefined}
									onOpenUser={(id) => {
										setSelectedUserId(id);
										setSelectedAuctionId(null);
										setSection("users");
									}}
									onAction={open}
								/>
							)}
							{section === "battles" && (
								<BattleOps
									data={data}
									page={page}
									onPageChange={setPage}
									selectedId={selectedBattleId}
									onSelect={setSelectedBattleId}
									detail={battleDetail.data}
									detailLoading={battleDetail.isPending}
									detailError={battleDetail.isError ? battleDetail.error.message : undefined}
									onOpenUser={(id) => {
										setSelectedUserId(id);
										setSelectedBattleId(null);
										setSection("users");
									}}
									onAction={open}
								/>
							)}
							{section === "audit" && (
								<SimpleRows
									rows={rows}
									render={(row) => (
										<div className="admin-item-main">
											<b>
												{row.action} · @{row.actor?.username ?? "système"}
											</b>
											<small>
												{row.reason ?? "Sans motif"} · {dateTime(row.createdAt)}
											</small>
										</div>
									)}
								/>
							)}
							{section === "danger" && (
								<div className="admin-danger-zone">
									<div className="admin-danger-heading">
										<ShieldAlert size={26} />
										<div>
											<span className="eyebrow">DANGEROUS OPERATIONS</span>
											<h3>Zone destructive</h3>
											<p>Ces actions modifient définitivement l’état du jeu. Elles nécessitent une confirmation textuelle et sont journalisées.</p>
										</div>
									</div>
									<div className="admin-danger-stats">
										<Data label="Définitions" value={data.definitions ?? 0} />
										<Data label="Exemplaires" value={data.instances ?? 0} />
										<Data label="Slots decks" value={data.deckCards ?? 0} />
										<Data label="Enchères" value={data.auctions ?? 0} />
										<Data label="Références packs" value={data.packCards ?? 0} />
										<Data label="Articles Wikipédia conservés" value={data.wikipediaArticles ?? 0} />
									</div>
									<section className="admin-danger-operation">
										<div>
											<span className="admin-danger-code">PURGE / CARD CATALOGUE</span>
											<h4>Supprimer toutes les cartes</h4>
											<p>
												Supprime toutes les définitions de cartes et leurs exemplaires, ainsi que les entrées de decks, enchères et références de packs qui
												en dépendent. Les articles Wikipédia restent en base afin de pouvoir régénérer le catalogue avec un nouveau scan/hydratage.
											</p>
										</div>
										<button
											onClick={() =>
												open({
													title: "Purger toutes les cartes",
													path: "/admin/cards/purge",
													method: "DELETE",
													danger: true,
													description:
														"Action irréversible. Les cartes et leur historique de jeu lié seront supprimés. Les articles Wikipédia ne seront pas supprimés.",
													fields: [{ name: "confirm", label: "Tapez SUPPRIMER TOUTES LES CARTES", required: true }, reason],
													payload: (form) => {
														if (form.get("confirm") !== "SUPPRIMER TOUTES LES CARTES") throw new Error("La phrase de confirmation est incorrecte.");
														return { confirm: form.get("confirm"), reason: form.get("reason") };
													},
												})
											}>
											<Trash2 size={16} /> PURGER LE CATALOGUE
										</button>
									</section>
								</div>
							)}
						</>
					)}
				</div>
			</div>

			<Modal open={Boolean(action)} onClose={() => setAction(null)} {...(action ? { title: action.title } : {})}>
				{action && (
					<form className={`stack-form admin-action-form ${action.danger ? "is-danger" : ""}`} onSubmit={submit}>
						{action.description && <p className="muted">{action.description}</p>}
						{action.fields.map((field) => (
							<label key={field.name}>
								{field.label}
								{field.options ? (
									<select name={field.name} defaultValue={field.value}>
										{field.options.map((option) => (
											<option key={option} value={option}>
												{option === "true" ? "Actif" : option === "false" ? "Désactivé" : (rarityNames[option] ?? option)}
											</option>
										))}
									</select>
								) : (
									<input
										name={field.name}
										type={field.type ?? "text"}
										defaultValue={field.value}
										required={field.required}
										placeholder={field.placeholder}
										minLength={field.name === "reason" ? 5 : undefined}
									/>
								)}
							</label>
						))}
						{!action.fields.length && <p>Cette action sera exécutée immédiatement et journalisée.</p>}
						{formError && (
							<p className="form-error" role="alert">
								{formError}
							</p>
						)}
						{mutation.isError && (
							<p className="form-error" role="alert">
								{mutation.error.message}
							</p>
						)}
						<Button type="submit" disabled={mutation.isPending}>
							{mutation.isPending ? "Enregistrement…" : action.danger ? "Confirmer l’action sensible" : "Confirmer"}
						</Button>
					</form>
				)}
			</Modal>
		</div>
	);
}

function Dashboard({ data }: { data: any }) {
	return (
		<>
			<Kpis
				values={[
					["Joueurs", data.users],
					["Actifs 24 h", data.activeUsers],
					["Nouveaux 24 h", data.newUsers],
					["Packs 24 h", data.packsOpened24h],
					["Cartes distribuées", data.cardInstances],
					["Crédits en circulation", data.creditsInCirculation],
					["Combats 24 h", data.battles24h],
					["Transactions 24 h", data.transactions24h],
					["Signalements ouverts", data.openModerationReports],
				]}
			/>
			<div className="admin-dashboard-grid">
				<Panel>
					<Database size={20} />
					<h3>Catalogue</h3>
					<p>{data.cardInstances ?? 0} exemplaires distribués. Les opérations de carte sont disponibles dans la section Catalogue.</p>
				</Panel>
				<Panel>
					<Users size={20} />
					<h3>Support joueurs</h3>
					<p>Ouvrez une fiche joueur pour consulter son inventaire, ses sessions, ses transactions et son activité.</p>
				</Panel>
				<Panel>
					<ShieldAlert size={20} />
					<h3>Modération & audit</h3>
					<p>{data.openModerationReports ?? 0} signalement(s) ouvert(s). Toute opération sensible conserve l’acteur, la cible, le motif et les valeurs avant/après.</p>
				</Panel>
			</div>
		</>
	);
}

function UserInspector({
	data,
	loading,
	error,
	onClose,
	open,
	onSelectCard,
}: {
	data: any;
	loading: boolean;
	error: Error | null;
	onClose(): void;
	open(action: Action): void;
	onSelectCard(id: string): void;
}) {
	const [tab, setTab] = useState<"overview" | "inventory" | "economy" | "activity">("overview");
	if (loading)
		return (
			<aside className="admin-inspector">
				<Panel>Chargement de la fiche…</Panel>
			</aside>
		);
	if (error || !data)
		return (
			<aside className="admin-inspector">
				<Panel>
					<p className="form-error">{error?.message ?? "Fiche introuvable"}</p>
					<button onClick={onClose}>Fermer</button>
				</Panel>
			</aside>
		);
	const u = data.user;
	const edit = () =>
		open({
			title: `Compte · @${u.username}`,
			path: `/admin/users/${u.id}`,
			method: "PATCH",
			fields: [
				{ name: "username", label: "Pseudo", value: u.username, required: true },
				{ name: "email", label: "E-mail", value: u.email, type: "email", required: true },
				{ name: "avatarUrl", label: "URL avatar", value: u.avatarUrl ?? "" },
				{ name: "role", label: "Rôle", value: u.role, options: ["USER", "VIP", "ADMIN"] },
				{ name: "status", label: "Statut", value: u.status, options: ["ACTIVE", "SUSPENDED", "BANNED"] },
				reason,
			],
			payload: (form) => ({
				username: form.get("username"),
				email: form.get("email"),
				avatarUrl: form.get("avatarUrl") || null,
				role: form.get("role"),
				status: form.get("status"),
				reason: form.get("reason"),
			}),
		});
	const progression = () =>
		open({
			title: `Progression · @${u.username}`,
			path: `/admin/users/${u.id}/progression`,
			method: "PATCH",
			fields: [
				{ name: "xp", label: "XP", type: "number", value: String(u.xp), required: true },
				{ name: "level", label: "Niveau", type: "number", value: String(u.level), required: true },
				{ name: "packCount", label: "Packs disponibles", type: "number", value: String(u.packCount), required: true },
				{ name: "pityCounter", label: "Compteur pity", type: "number", value: String(u.pityCounter), required: true },
				{ name: "wins", label: "Victoires", type: "number", value: String(u.wins), required: true },
				{ name: "losses", label: "Défaites", type: "number", value: String(u.losses), required: true },
				reason,
			],
			payload: (form) => ({
				xp: Number(form.get("xp")),
				level: Number(form.get("level")),
				packCount: Number(form.get("packCount")),
				pityCounter: Number(form.get("pityCounter")),
				wins: Number(form.get("wins")),
				losses: Number(form.get("losses")),
				reason: form.get("reason"),
			}),
		});

	return (
		<aside className="admin-inspector">
			<div className="admin-inspector-head">
				<div className="admin-profile">
					<span>{u.username.slice(0, 1).toUpperCase()}</span>
					<div>
						<small>PLAYER / {u.id.slice(0, 8)}</small>
						<h3>@{u.username}</h3>
						<p>{u.email}</p>
					</div>
				</div>
				<button onClick={onClose} aria-label="Fermer">
					<X size={18} />
				</button>
			</div>
			<div className="admin-detail-tags">
				<span className="admin-tag">{u.role}</span>
				<span className={`admin-tag status-${String(u.status).toLowerCase()}`}>{u.status}</span>
				<span className="admin-tag">Créé {dateShort(u.createdAt)}</span>
			</div>
			<div className="admin-inspector-kpis">
				<div>
					<small>Solde</small>
					<strong>{u.wallet?.balance ?? 0} C</strong>
				</div>
				<div>
					<small>Cartes</small>
					<strong>{u._count?.cards ?? 0}</strong>
				</div>
				<div>
					<small>Decks</small>
					<strong>{u._count?.decks ?? 0}</strong>
				</div>
				<div>
					<small>Packs</small>
					<strong>{u.packCount}</strong>
				</div>
			</div>
			<div className="admin-detail-tabs">
				{(["overview", "inventory", "economy", "activity"] as const).map((value) => (
					<button className={tab === value ? "active" : ""} key={value} onClick={() => setTab(value)}>
						{value === "overview" ? "Compte" : value === "inventory" ? "Inventaire" : value === "economy" ? "Économie" : "Activité"}
					</button>
				))}
			</div>

			{tab === "overview" && (
				<div className="admin-detail-body">
					<section>
						<h4>Progression</h4>
						<div className="admin-data-grid">
							<Data label="Niveau" value={u.level} />
							<Data label="XP" value={u.xp} />
							<Data label="Pity" value={u.pityCounter} />
							<Data label="Victoires" value={u.wins} />
							<Data label="Défaites" value={u.losses} />
							<Data label="Dernier pack regen." value={dateTime(u.lastPackGenerationAt)} />
						</div>
					</section>
					<section>
						<h4>Actions compte</h4>
						{u.status === "DELETED" ? (
							<div className="admin-deleted-account">
								<ShieldAlert size={17} />
								<div>
									<b>Compte anonymisé</b>
									<p>
										État terminal : les données et historiques conservés restent consultables, mais aucune progression, identité ou balance ne peut être
										modifiée.
									</p>
								</div>
							</div>
						) : (
							<div className="admin-action-grid">
								<button onClick={edit}>
									<UserCog size={16} /> Modifier le compte
								</button>
								<button onClick={progression}>
									<Gauge size={16} /> Progression & packs
								</button>
								<button
									onClick={() =>
										open({
											title: `Retirer la photo · @${u.username}`,
											path: `/admin/users/${u.id}`,
											method: "PATCH",
											fields: [reason],
											payload: (form) => ({ avatarUrl: null, reason: form.get("reason") }),
										})
									}>
									<UserCog size={16} /> Retirer la photo
								</button>
								<button
									onClick={() =>
										open({
											title: `Réinitialiser la vitrine · @${u.username}`,
											path: `/admin/users/${u.id}/reset-showcase`,
											method: "POST",
											fields: [reason],
											payload: (form) => ({ reason: form.get("reason") }),
										})
									}>
									<RefreshCw size={16} /> Réinitialiser la vitrine
								</button>
								<button
									onClick={() =>
										open({
											title: `Crédits · @${u.username}`,
											path: `/admin/users/${u.id}/credits`,
											method: "POST",
											fields: [{ name: "amount", label: "Montant signé (+ ou −)", type: "number", required: true }, reason],
											payload: (form) => ({ amount: String(form.get("amount")), reason: form.get("reason"), idempotencyKey: idempotencyKey() }),
										})
									}>
									<Coins size={16} /> Ajouter / retirer crédits
								</button>
								<button
									onClick={() =>
										open({
											title: `Déconnecter @${u.username}`,
											path: `/admin/users/${u.id}/sessions/revoke`,
											method: "POST",
											fields: [reason],
											payload: (form) => ({ reason: form.get("reason") }),
										})
									}>
									<LogOut size={16} /> Révoquer les sessions
								</button>
								<button
									className="danger"
									onClick={() =>
										open({
											title: `Supprimer @${u.username}`,
											path: `/admin/users/${u.id}`,
											method: "DELETE",
											danger: true,
											description:
												"Le compte sera anonymisé et ses sessions révoquées. L’historique de jeu non personnel reste attaché à un identifiant anonymisé.",
											fields: [{ name: "confirm", label: `Tapez ${u.username} pour confirmer`, required: true }, reason],
											payload: (form) => {
												if (form.get("confirm") !== u.username) throw new Error(`Confirmation incorrecte : tapez ${u.username}.`);
												return { reason: form.get("reason") };
											},
										})
									}>
									<Trash2 size={16} /> Supprimer / anonymiser
								</button>
							</div>
						)}
					</section>
					<section>
						<h4>Sessions</h4>
						<div className="admin-compact-list">
							{data.sessions.map((session: any) => (
								<div key={session.id}>
									<div>
										<b>{session.revokedAt ? "Révoquée" : "Active"}</b>
										<small>{session.userAgent || "Agent inconnu"}</small>
									</div>
									<span>{dateTime(session.lastSeenAt)}</span>
								</div>
							))}
						</div>
					</section>
				</div>
			)}

			{tab === "inventory" && (
				<div className="admin-detail-body">
					<section>
						<div className="admin-section-inline">
							<h4>
								Cartes ({data.cards.length}
								{u._count?.cards > data.cards.length ? "+" : ""})
							</h4>
							<small>100 dernières</small>
						</div>
						<div className="admin-inventory-list">
							{data.cards.map((instance: any) => (
								<div key={instance.id} className="admin-inventory-row">
									<button onClick={() => onSelectCard(instance.definition.id)}>
										<span className="admin-mini-art">
											{instance.definition.article.imageUrl ? (
												<img src={instance.definition.article.imageUrl} alt="" />
											) : (
												instance.definition.article.title.slice(0, 1)
											)}
										</span>
										<div>
											<b>{instance.definition.article.title}</b>
											<small>
												#{instance.serialNumber} · {rarityNames[instance.definition.rarity]} · {instance.status}
											</small>
										</div>
									</button>
									<div className="admin-inventory-actions">
										{["AVAILABLE", "LOCKED"].includes(instance.status) && !instance.deckCard && !instance.auction && (
											<button
												className="icon-admin"
												title={instance.status === "LOCKED" ? "Déverrouiller" : "Verrouiller"}
												onClick={() =>
													open({
														title: `${instance.status === "LOCKED" ? "Déverrouiller" : "Verrouiller"} ${instance.definition.article.title}`,
														path: `/admin/card-instances/${instance.id}`,
														method: "PATCH",
														fields: [reason],
														payload: (form) => ({ locked: instance.status !== "LOCKED", reason: form.get("reason") }),
													})
												}>
												{instance.status === "LOCKED" ? <Unlock size={14} /> : <Lock size={14} />}
											</button>
										)}
										<button
											className="icon-danger"
											onClick={() =>
												open({
													title: `Retirer ${instance.definition.article.title}`,
													path: `/admin/users/${u.id}/cards/${instance.id}`,
													method: "DELETE",
													danger: true,
													description: instance.deckCard
														? "Cette carte est dans un deck et devra d’abord en être retirée."
														: instance.auction
															? "Cette carte possède un historique d’enchère et ne peut pas être supprimée physiquement."
															: "L’exemplaire sera définitivement retiré de l’inventaire.",
													fields: [reason],
													payload: (form) => ({ reason: form.get("reason") }),
												})
											}>
											<Trash2 size={14} />
										</button>
									</div>
								</div>
							))}
						</div>
					</section>
					<section>
						<h4>Decks</h4>
						{data.decks.length ? (
							data.decks.map((deck: any) => (
								<div className="admin-deck" key={deck.id}>
									<div>
										<b>{deck.name}</b>
										<small>
											{deck.active ? "ACTIF" : "INACTIF"} · {deck.cards.length} cartes
										</small>
									</div>
									<div>
										{deck.cards.map((entry: any) => (
											<span key={entry.id}>
												{entry.slot + 1}. {entry.cardInstance.definition.article.title}
											</span>
										))}
									</div>
								</div>
							))
						) : (
							<p className="muted">Aucun deck.</p>
						)}
					</section>
				</div>
			)}

			{tab === "economy" && (
				<div className="admin-detail-body">
					<section>
						<h4>50 dernières transactions</h4>
						<div className="admin-ledger">
							{data.walletTransactions.map((tx: any) => (
								<div key={tx.id}>
									<span className={Number(tx.amount) >= 0 ? "positive" : "negative"}>
										{Number(tx.amount) >= 0 ? "+" : ""}
										{tx.amount} C
									</span>
									<div>
										<b>{tx.type}</b>
										<small>
											{tx.originType}
											{tx.originId ? ` · ${tx.originId.slice(0, 8)}` : ""}
										</small>
									</div>
									<time>{dateTime(tx.createdAt)}</time>
								</div>
							))}
						</div>
					</section>
					<section>
						<h4>Enchères récentes</h4>
						<div className="admin-compact-list">
							{data.auctions.map((auction: any) => (
								<div key={auction.id}>
									<div>
										<b>{auction.cardInstance?.definition?.article?.title ?? "Carte"}</b>
										<small>
											{auction.status} · vendeur @{auction.seller?.username}
											{auction.winner ? ` · gagnant @${auction.winner.username}` : ""}
										</small>
									</div>
									<span>{auction.currentPrice} C</span>
								</div>
							))}
						</div>
					</section>
				</div>
			)}

			{tab === "activity" && (
				<div className="admin-detail-body">
					<section>
						<h4>Packs récents</h4>
						<div className="admin-compact-list">
							{data.packOpenings.map((pack: any) => (
								<div key={pack.id}>
									<div>
										<b>{rarityNames[pack.bestRarity]} max</b>
										<small>{pack.cards.map((card: any) => card.definition.article.title).join(" · ")}</small>
									</div>
									<span>{dateTime(pack.createdAt)}</span>
								</div>
							))}
						</div>
					</section>
					<section>
						<h4>Combats</h4>
						<div className="admin-compact-list">
							{data.battles.map((battle: any) => (
								<div key={battle.id}>
									<div>
										<b>
											@{battle.challenger.username} vs @{battle.opponent.username}
										</b>
										<small>{battle.status}</small>
									</div>
									<span>{dateTime(battle.createdAt)}</span>
								</div>
							))}
						</div>
					</section>
					<section>
						<h4>Journal ciblé</h4>
						<div className="admin-compact-list">
							{data.auditLogs.map((log: any) => (
								<div key={log.id}>
									<div>
										<b>{log.action}</b>
										<small>
											@{log.actor?.username ?? "système"} · {log.reason ?? "Sans motif"}
										</small>
									</div>
									<span>{dateTime(log.createdAt)}</span>
								</div>
							))}
						</div>
					</section>
				</div>
			)}
		</aside>
	);
}

function CardInspector({
	data,
	loading,
	error,
	onClose,
	open,
	onSelectUser,
}: {
	data: any;
	loading: boolean;
	error: Error | null;
	onClose(): void;
	open(action: Action): void;
	onSelectUser(id: string): void;
}) {
	const [tab, setTab] = useState<"overview" | "owners" | "drops" | "audit">("overview");
	if (loading)
		return (
			<aside className="admin-inspector">
				<Panel>Chargement de la carte…</Panel>
			</aside>
		);
	if (error || !data)
		return (
			<aside className="admin-inspector">
				<Panel>
					<p className="form-error">{error?.message ?? "Carte introuvable"}</p>
					<button onClick={onClose}>Fermer</button>
				</Panel>
			</aside>
		);
	const c = data.definition;
	const image = c.imageOverrideUrl || c.article.imageUrl;
	return (
		<aside className="admin-inspector">
			<div className="admin-inspector-head">
				<div className="admin-card-title">
					{image ? <img src={image} alt="" /> : <span>{c.article.title.slice(0, 1)}</span>}
					<div>
						<small>CARD / {c.id.slice(0, 8)}</small>
						<h3>{c.article.title}</h3>
						<p>
							{rarityNames[c.rarity]} · {c.active ? "active" : "masquée"}
						</p>
					</div>
				</div>
				<button onClick={onClose} aria-label="Fermer">
					<X size={18} />
				</button>
			</div>
			<div className="admin-inspector-kpis">
				<div>
					<small>ATK</small>
					<strong>{c.attack}</strong>
				</div>
				<div>
					<small>DEF</small>
					<strong>{c.defense}</strong>
				</div>
				<div>
					<small>PWR</small>
					<strong>{c.power}</strong>
				</div>
				<div>
					<small>Exemplaires</small>
					<strong>{c._count?.instances ?? 0}</strong>
				</div>
			</div>
			<div className="admin-detail-tabs">
				{(["overview", "owners", "drops", "audit"] as const).map((value) => (
					<button className={tab === value ? "active" : ""} key={value} onClick={() => setTab(value)}>
						{value === "overview" ? "Carte" : value === "owners" ? "Propriétaires" : value === "drops" ? "Drops" : "Journal"}
					</button>
				))}
			</div>

			{tab === "overview" && (
				<div className="admin-detail-body">
					<section>
						<h4>Valeurs & source</h4>
						<div className="admin-data-grid">
							<Data label="Valeur base" value={`${c.baseValue} C`} />
							<Data label="Marché" value={`${c.marketValue} C`} />
							<Data label="Score rareté" value={Number(c.rarityScore).toFixed(4)} />
							<Data label="Pageviews/j" value={c.article.avgDailyViews365d > 0 ? Math.round(c.article.avgDailyViews365d) : "Non disponibles"} />
							<Data label="Type" value={c.article.articleType ?? "OTHER"} />
							<Data label="Longueur article" value={c.article.articleLength} />
							<Data label="Références" value={c.article.referenceCount} />
						</div>
						<a className="admin-source-link" href={c.article.url} target="_blank" rel="noreferrer">
							Ouvrir l’article Wikipédia
						</a>
					</section>
					<section>
						<h4>Actions catalogue</h4>
						<div className="admin-action-grid">
							<button onClick={() => open(cardEditAction(c))}>
								<Settings size={16} /> Overrides & visibilité
							</button>
							<button
								onClick={() =>
									open({
										title: `Attribuer ${c.article.title}`,
										path: `/admin/cards/${c.id}/grant`,
										method: "POST",
										description: "Le destinataire peut être indiqué par pseudo, e-mail ou UUID.",
										fields: [
											{ name: "recipient", label: "Joueur", placeholder: "pseudo ou e-mail", required: true },
											{ name: "quantity", label: "Quantité (1–25)", type: "number", value: "1", required: true },
											reason,
										],
										payload: (form) => ({ recipient: form.get("recipient"), quantity: Number(form.get("quantity")), reason: form.get("reason") }),
									})
								}>
								<Gift size={16} /> Attribuer à un joueur
							</button>
							<button
								onClick={() =>
									open({ title: `Recalculer ${c.article.title}`, path: `/admin/cards/${c.id}/recalculate`, method: "POST", fields: [], payload: () => ({}) })
								}>
								<RefreshCw size={16} /> Recalculer via Wikipédia
							</button>
							<button
								onClick={() =>
									open({
										title: c.active ? `Masquer ${c.article.title}` : `Réactiver ${c.article.title}`,
										path: `/admin/cards/${c.id}`,
										method: "PATCH",
										danger: c.active,
										fields: [reason],
										payload: (form) => ({ active: !c.active, reason: form.get("reason") }),
									})
								}>
								{c.active ? <Trash2 size={16} /> : <PackagePlus size={16} />} {c.active ? "Retirer des futurs packs" : "Réactiver dans le catalogue"}
							</button>
						</div>
					</section>
				</div>
			)}

			{tab === "owners" && (
				<div className="admin-detail-body">
					<section>
						<h4>100 derniers exemplaires</h4>
						<div className="admin-compact-list">
							{data.instances.map((instance: any) => (
								<button className="admin-owner-row" key={instance.id} onClick={() => onSelectUser(instance.owner.id)}>
									<div>
										<b>@{instance.owner.username}</b>
										<small>
											#{instance.serialNumber} · {instance.status}
											{instance.auction ? ` · enchère ${instance.auction.status}` : ""}
										</small>
									</div>
									<span>{dateTime(instance.mintedAt)}</span>
								</button>
							))}
						</div>
					</section>
				</div>
			)}
			{tab === "drops" && (
				<div className="admin-detail-body">
					<section>
						<h4>50 derniers packs contenant cette carte</h4>
						<div className="admin-compact-list">
							{data.recentPackCards.map((drop: any) => (
								<div key={drop.id}>
									<div>
										<b>@{drop.packOpening.user.username}</b>
										<small>
											Pack {drop.packOpening.id.slice(0, 8)} · meilleure rareté {rarityNames[drop.packOpening.bestRarity]}
										</small>
									</div>
									<span>{dateTime(drop.packOpening.createdAt)}</span>
								</div>
							))}
						</div>
					</section>
				</div>
			)}
			{tab === "audit" && (
				<div className="admin-detail-body">
					<section>
						<h4>Journal carte</h4>
						<div className="admin-compact-list">
							{data.auditLogs.map((log: any) => (
								<div key={log.id}>
									<div>
										<b>{log.action}</b>
										<small>
											@{log.actor?.username ?? "système"} · {log.reason ?? "Sans motif"}
										</small>
									</div>
									<span>{dateTime(log.createdAt)}</span>
								</div>
							))}
						</div>
					</section>
				</div>
			)}
		</aside>
	);
}

function cardEditAction(c: any): Action {
	return {
		title: `Modifier ${c.article.title}`,
		path: `/admin/cards/${c.id}`,
		method: "PATCH",
		fields: [
			{ name: "rarityOverride", label: "Rareté", value: c.rarityOverride ?? c.rarity, options: Object.keys(rarityNames) },
			{ name: "attackOverride", label: "Attaque", type: "number", value: String(c.attackOverride ?? c.attack) },
			{ name: "defenseOverride", label: "Défense", type: "number", value: String(c.defenseOverride ?? c.defense) },
			{ name: "baseValueOverride", label: "Valeur de base", type: "number", value: String(c.baseValueOverride ?? c.baseValue) },
			{ name: "imageOverrideUrl", label: "URL image override", value: c.imageOverrideUrl ?? "" },
			{ name: "active", label: "Catalogue", value: String(c.active), options: ["true", "false"] },
			reason,
		],
		payload: (form) => ({
			rarityOverride: form.get("rarityOverride"),
			attackOverride: Number(form.get("attackOverride")),
			defenseOverride: Number(form.get("defenseOverride")),
			baseValueOverride: String(form.get("baseValueOverride")),
			imageOverrideUrl: form.get("imageOverrideUrl") || null,
			active: form.get("active") === "true",
			reason: form.get("reason"),
		}),
	};
}

function EconomyOps({
	data,
	range,
	onWindowChange,
	onOpenUser,
}: {
	data: any;
	range: "1h" | "24h" | "7d";
	onWindowChange(value: "1h" | "24h" | "7d"): void;
	onOpenUser(id: string): void;
}) {
	const transactionTypes = data?.transactionTypes ?? [];
	const recentTransactions = data?.recentTransactions ?? [];
	const topCards = data?.topCards ?? [];
	const net = creditDifference(data?.created, data?.spentOrHeld);
	return (
		<div className="admin-ops-stack">
			<div className="admin-ops-toolbar">
				<div>
					<span className="eyebrow">LIVE ECONOMY / AGRÉGATS DB</span>
					<h3>Santé de l’économie</h3>
					<p>Vue bornée, sans chargement du ledger complet. Les écritures récentes servent au diagnostic, pas au calcul des totaux.</p>
				</div>
				<div className="admin-ops-segmented" aria-label="Fenêtre d’analyse">
					{(["1h", "24h", "7d"] as const).map((value) => (
						<button key={value} className={range === value ? "active" : ""} onClick={() => onWindowChange(value)}>
							{value === "1h" ? "1 heure" : value === "24h" ? "24 heures" : "7 jours"}
						</button>
					))}
				</div>
			</div>

			<div className="admin-ops-kpis">
				<OpsKpi label="Masse monétaire" value={formatCredits(data?.mass)} hint={`${data?.walletCount ?? 0} wallets`} />
				<OpsKpi label="Solde moyen" value={formatCredits(data?.averageBalance)} hint="Moyenne globale" />
				<OpsKpi label="Crédits entrants" value={formatCredits(data?.created)} tone="positive" hint={range} />
				<OpsKpi label="Crédits sortants / réservés" value={formatCredits(data?.spentOrHeld)} tone="warning" hint={range} />
				<OpsKpi label="Flux net" value={formatSignedCredits(net)} tone={net > 0n ? "positive" : net < 0n ? "warning" : undefined} hint={range} />
				<OpsKpi label="Transactions" value={formatInteger(data?.transactionCount)} hint={range} />
				<OpsKpi label="Ventes réglées" value={formatInteger(data?.sales?._count?.id)} hint={formatCredits(data?.sales?._sum?.currentPrice)} />
				<OpsKpi
					label="Enchères expirées"
					value={formatInteger(data?.overdueAuctions)}
					tone={Number(data?.overdueAuctions ?? 0) > 0 ? "danger" : "positive"}
					hint={`${data?.activeAuctions ?? 0} actives`}
				/>
			</div>

			<div className="admin-ops-grid">
				<Panel className="admin-ops-panel">
					<div className="admin-ops-panel-head">
						<div>
							<small>RÉPARTITION</small>
							<h4>Types de transactions</h4>
						</div>
						<span>{range}</span>
					</div>
					<div className="admin-ops-metric-list">
						{transactionTypes.map((row: any) => (
							<div key={row.type}>
								<div>
									<b>{walletTypeLabel(row.type)}</b>
									<small>{formatInteger(row.count)} opérations</small>
								</div>
								<strong className={creditToBigInt(row.net) >= 0n ? "is-positive" : "is-negative"}>{formatSignedCredits(row.net)}</strong>
							</div>
						))}
						{transactionTypes.length === 0 && <p className="admin-ops-empty">Aucune transaction sur cette fenêtre.</p>}
					</div>
				</Panel>

				<Panel className="admin-ops-panel admin-ops-ledger">
					<div className="admin-ops-panel-head">
						<div>
							<small>LEDGER / ÉCHANTILLON RÉCENT</small>
							<h4>Dernières écritures</h4>
						</div>
						<span>{recentTransactions.length} lignes</span>
					</div>
					<div className="admin-ops-table">
						<div className="admin-ops-table-head">
							<span>Joueur</span>
							<span>Type</span>
							<span>Montant</span>
							<span>Solde</span>
							<span>Origine</span>
							<span>Date</span>
						</div>
						{recentTransactions.map((tx: any) => (
							<div className="admin-ops-table-row" key={tx.id}>
								<button className="admin-ops-link" onClick={() => onOpenUser(tx.wallet.user.id)}>
									@{tx.wallet.user.username}
								</button>
								<span>{walletTypeLabel(tx.type)}</span>
								<strong className={creditToBigInt(tx.amount) >= 0n ? "is-positive" : "is-negative"}>{formatSignedCredits(tx.amount)}</strong>
								<span>{formatCredits(tx.balanceAfter)}</span>
								<span className="admin-ops-origin">
									{tx.originType}
									{tx.originId ? ` · ${String(tx.originId).slice(0, 8)}` : ""}
								</span>
								<time>{dateTime(tx.createdAt)}</time>
							</div>
						))}
					</div>
				</Panel>
			</div>

			<Panel className="admin-ops-panel">
				<div className="admin-ops-panel-head">
					<div>
						<small>MARKET SIGNAL</small>
						<h4>Cartes à plus forte valeur marché</h4>
					</div>
					<span>Top {topCards.length}</span>
				</div>
				<div className="admin-ops-card-strip">
					{topCards.map((card: any) => (
						<div key={card.id}>
							<span className="admin-ops-rarity">{rarityNames[card.rarity] ?? card.rarity}</span>
							<b>{card.article.title}</b>
							<strong>{formatCredits(card.marketValue)}</strong>
							<small>
								{card._count?.instances ?? 0} exemplaires · moy. 24 h {formatCredits(card.avgPrice24h)}
							</small>
						</div>
					))}
				</div>
			</Panel>
		</div>
	);
}

function AuctionOps({
	data,
	page,
	onPageChange,
	selectedId,
	onSelect,
	detail,
	detailLoading,
	detailError,
	onOpenUser,
	onAction,
}: {
	data: any;
	page: number;
	onPageChange(page: number): void;
	selectedId: string | null;
	onSelect(id: string | null): void;
	detail: any;
	detailLoading: boolean;
	detailError?: string | undefined;
	onOpenUser(id: string): void;
	onAction(action: Action): void;
}) {
	const rows = data?.items ?? [];
	const statuses24h = data?.summary?.statuses24h ?? {};
	return (
		<div className="admin-ops-stack">
			<div className="admin-ops-kpis">
				<OpsKpi label="Actives maintenant" value={formatInteger(data?.summary?.activeNow)} hint="État courant" />
				<OpsKpi label="Réglées 24 h" value={formatInteger(statuses24h.SETTLED)} hint="Fenêtre bornée" />
				<OpsKpi label="Annulées 24 h" value={formatInteger(statuses24h.CANCELLED)} hint="Fenêtre bornée" />
				<OpsKpi
					label="Expirées non réglées"
					value={formatInteger(data?.summary?.overdue)}
					tone={Number(data?.summary?.overdue ?? 0) > 0 ? "danger" : "positive"}
					hint="À surveiller"
				/>
				<OpsKpi label="Enchères placées 24 h" value={formatInteger(data?.summary?.bids24h)} hint="Charge marché" />
			</div>

			<div className={`admin-ops-master-detail ${selectedId ? "has-detail" : ""}`}>
				<Panel className="admin-ops-panel">
					<div className="admin-ops-panel-head">
						<div>
							<small>AUCTION OPERATIONS</small>
							<h4>Flux d’enchères</h4>
						</div>
						<span>Page {page}</span>
					</div>
					<div className="admin-ops-auctions">
						{rows.map((row: any) => {
							const overdue = row.status === "ACTIVE" && new Date(row.endsAt).getTime() <= Date.now();
							return (
								<article className={`admin-ops-auction-row ${overdue ? "is-overdue" : ""} ${selectedId === row.id ? "selected" : ""}`} key={row.id}>
									<div className="admin-ops-auction-card">
										<span className="admin-ops-rarity">{rarityNames[row.cardInstance?.definition?.rarity] ?? row.cardInstance?.definition?.rarity}</span>
										<b>{row.cardInstance?.definition?.article?.title ?? "Carte inconnue"}</b>
										<small>
											{String(row.id).slice(0, 8)} · créée {dateTime(row.createdAt)}
										</small>
									</div>
									<div>
										<small>Vendeur</small>
										<button className="admin-ops-link" onClick={() => onOpenUser(row.seller.id)}>
											@{row.seller.username}
										</button>
									</div>
									<div>
										<small>Leader</small>
										{row.winner ? (
											<button className="admin-ops-link" onClick={() => onOpenUser(row.winner.id)}>
												@{row.winner.username}
											</button>
										) : (
											<b>-</b>
										)}
									</div>
									<div>
										<small>Prix actuel</small>
										<strong>{formatCredits(row.currentPrice)}</strong>
										<span>{row._count?.bids ?? 0} offre(s)</span>
									</div>
									<div>
										<small>Fin</small>
										<strong>{dateTime(row.endsAt)}</strong>
										<span>{row.extensionCount ?? 0} extension(s)</span>
									</div>
									<div className="admin-ops-row-actions">
										<span className={`admin-ops-status status-${overdue ? "ended" : String(row.status).toLowerCase()}`}>
											{overdue ? "EXPIRÉE" : row.status}
										</span>
										<button onClick={() => onSelect(selectedId === row.id ? null : row.id)}>Inspecter</button>
										{overdue && (
											<button
												onClick={() =>
													onAction({
														title: "Régler l’enchère expirée",
														path: `/admin/auctions/${row.id}/settle`,
														method: "POST",
														description: "Relance le règlement transactionnel normal. Aucun règlement anticipé n’est autorisé.",
														fields: [reason],
														payload: (form) => ({ reason: form.get("reason") }),
													})
												}>
												Régler
											</button>
										)}
										{row.status === "ACTIVE" && !overdue && (
											<button
												className="danger"
												onClick={() =>
													onAction({
														title: "Annuler cette enchère",
														path: `/admin/auctions/${row.id}/cancel`,
														method: "POST",
														danger: true,
														description: "La meilleure offre est remboursée et la carte redevient disponible. L’opération est journalisée.",
														fields: [reason],
														payload: (form) => ({ reason: form.get("reason") }),
													})
												}>
												Annuler
											</button>
										)}
									</div>
								</article>
							);
						})}
						{rows.length === 0 && <div className="admin-ops-empty">Aucune enchère pour ces filtres.</div>}
					</div>
					<OpsPagination
						page={page}
						hasMore={Boolean(data?.hasMore)}
						onChange={(next) => {
							onSelect(null);
							onPageChange(next);
						}}
					/>
				</Panel>

				{selectedId && (
					<aside className="admin-ops-battle-detail admin-ops-auction-detail">
						<div className="admin-ops-detail-head">
							<div>
								<small>INSPECTEUR D’ENCHÈRE</small>
								<h4>{detail?.cardInstance?.definition?.article?.title ?? "Chargement…"}</h4>
							</div>
							<button onClick={() => onSelect(null)} aria-label="Fermer">
								×
							</button>
						</div>
						{detailLoading && <p className="admin-ops-empty">Chargement du détail…</p>}
						{detailError && <p className="form-error admin-ops-detail-error">{detailError}</p>}
						{detail && (
							<>
								<div className="admin-ops-detail-kpis">
									<Data label="Statut" value={detail.status} />
									<Data label="Prix actuel" value={formatCredits(detail.currentPrice)} />
									<Data label="Prix de départ" value={formatCredits(detail.startingPrice)} />
									<Data label="Incrément mini." value={formatCredits(detail.minimumIncrement)} />
									<Data label="Offres" value={detail._count?.bids ?? 0} />
									<Data label="Extensions" value={detail.extensionCount ?? 0} />
									<Data label="Créée" value={dateTime(detail.createdAt)} />
									<Data label="Fin" value={dateTime(detail.endsAt)} />
								</div>
								<div className="admin-ops-player-pair">
									<button onClick={() => onOpenUser(detail.seller.id)}>
										<span>Vendeur · @{detail.seller.username}</span>
										<strong>{formatCredits(detail.currentPrice)}</strong>
										<small>Voir le profil</small>
									</button>
									{detail.winner ? (
										<button onClick={() => onOpenUser(detail.winner.id)}>
											<span>Leader · @{detail.winner.username}</span>
											<strong>{formatCredits(detail.currentPrice)}</strong>
											<small>Voir le profil</small>
										</button>
									) : (
										<div className="admin-ops-no-winner">
											<span>Aucun enchérisseur</span>
											<strong>-</strong>
											<small>Aucune offre valide</small>
										</div>
									)}
								</div>
								<div className="admin-ops-bids">
									<div className="admin-ops-panel-head">
										<div>
											<small>HISTORIQUE DES OFFRES</small>
											<h4>{detail._count?.bids ?? 0} offre(s)</h4>
										</div>
										<span>{detail.bidsTruncated ? "100 dernières" : "Complet"}</span>
									</div>
									{detail.bids?.map((bid: any) => (
										<div className="admin-ops-bid-row" key={bid.id}>
											<button className="admin-ops-link" onClick={() => onOpenUser(bid.bidder.id)}>
												@{bid.bidder.username}
											</button>
											<strong>{formatCredits(bid.amount)}</strong>
											<time>{dateTime(bid.createdAt)}</time>
										</div>
									))}
									{!detail.bids?.length && <div className="admin-ops-empty">Aucune offre sur cette enchère.</div>}
								</div>
							</>
						)}
					</aside>
				)}
			</div>
		</div>
	);
}

function BattleOps({
	data,
	page,
	onPageChange,
	selectedId,
	onSelect,
	detail,
	detailLoading,
	detailError,
	onOpenUser,
	onAction,
}: {
	data: any;
	page: number;
	onPageChange(page: number): void;
	selectedId: string | null;
	onSelect(id: string | null): void;
	detail: any;
	detailLoading: boolean;
	detailError?: string | undefined;
	onOpenUser(id: string): void;
	onAction(action: Action): void;
}) {
	const rows = data?.items ?? [];
	const statuses24h = data?.summary?.statuses24h ?? {};
	const currentStatuses = data?.summary?.currentStatuses ?? {};
	return (
		<div className="admin-ops-stack">
			<div className="admin-ops-kpis">
				<OpsKpi label="En cours" value={formatInteger(currentStatuses.ACTIVE)} hint="État courant" />
				<OpsKpi label="En attente" value={formatInteger((currentStatuses.PENDING ?? 0) + (currentStatuses.ACCEPTED ?? 0))} hint="État courant" />
				<OpsKpi label="Terminés 24 h" value={formatInteger(statuses24h.COMPLETED)} hint="Fenêtre bornée" />
				<OpsKpi label="Créés 24 h" value={formatInteger(data?.summary?.created24h)} hint="Volume" />
				<OpsKpi
					label="Actifs > 20 min"
					value={formatInteger(data?.summary?.staleActive)}
					tone={Number(data?.summary?.staleActive ?? 0) > 0 ? "warning" : "positive"}
					hint="À inspecter"
				/>
			</div>

			<div className={`admin-ops-master-detail ${selectedId ? "has-detail" : ""}`}>
				<Panel className="admin-ops-panel">
					<div className="admin-ops-panel-head">
						<div>
							<small>BATTLE OPERATIONS</small>
							<h4>Combats récents</h4>
						</div>
						<span>Page {page}</span>
					</div>
					<div className="admin-ops-battles">
						{rows.map((row: any) => (
							<article className={`admin-ops-battle-row ${selectedId === row.id ? "selected" : ""}`} key={row.id}>
								<button className="admin-ops-battle-open" onClick={() => onSelect(row.id)}>
									<div>
										<b>@{row.challenger.username}</b>
										<span>
											{row.challengerScore} - {row.opponentScore}
										</span>
										<b>@{row.opponent.username}</b>
									</div>
									<small>
										{row._count?.turns ?? 0} manche(s) · moteur {row.battleEngineVersion}
									</small>
								</button>
								<div className="admin-ops-row-actions">
									<span className={`admin-ops-status status-${String(row.status).toLowerCase()}`}>{row.status}</span>
									<time>{dateTime(row.createdAt)}</time>
									{["PENDING", "ACCEPTED", "ACTIVE"].includes(row.status) && (
										<button
											className="danger"
											onClick={() =>
												onAction({
													title: "Interrompre ce combat",
													path: `/admin/battles/${row.id}/cancel`,
													method: "POST",
													danger: true,
													description: "À utiliser pour un duel bloqué ou invalide. Aucun gain ni perte n’est attribué par cette interruption.",
													fields: [reason],
													payload: (form) => ({ reason: form.get("reason") }),
												})
											}>
											Interrompre
										</button>
									)}
								</div>
							</article>
						))}
						{rows.length === 0 && <div className="admin-ops-empty">Aucun combat pour ces filtres.</div>}
					</div>
					<OpsPagination
						page={page}
						hasMore={Boolean(data?.hasMore)}
						onChange={(next) => {
							onSelect(null);
							onPageChange(next);
						}}
					/>
				</Panel>

				{selectedId && (
					<aside className="admin-ops-battle-detail">
						<div className="admin-ops-detail-head">
							<div>
								<small>INSPECTEUR DE COMBAT</small>
								<h4>{detail ? `@${detail.challenger.username} / @${detail.opponent.username}` : "Chargement…"}</h4>
							</div>
							<button onClick={() => onSelect(null)} aria-label="Fermer">
								×
							</button>
						</div>
						{detailLoading && <p className="admin-ops-empty">Chargement du détail…</p>}
						{detailError && <p className="form-error admin-ops-detail-error">{detailError}</p>}
						{detail && (
							<>
								<div className="admin-ops-detail-kpis">
									<Data label="Statut" value={detail.status} />
									<Data label="Score" value={`${detail.challengerScore} - ${detail.opponentScore}`} />
									<Data label="Moteur" value={detail.battleEngineVersion} />
									<Data label="Seed" value={detail.seed} />
								</div>
								<div className="admin-ops-player-pair">
									{[
										{ user: detail.challenger, score: detail.challengerScore },
										{ user: detail.opponent, score: detail.opponentScore },
									].map((player) => {
										const setup = detail.players?.find((entry: any) => entry.userId === player.user.id);
										return (
											<button key={player.user.id} onClick={() => onOpenUser(player.user.id)}>
												<span>@{player.user.username}</span>
												<strong>{player.score}</strong>
												<small>{setup?.deck?.name ?? "Deck inconnu"}</small>
											</button>
										);
									})}
								</div>
								<div className="admin-ops-timeline">
									<div className="admin-ops-panel-head">
										<div>
											<small>TRACE SERVEUR</small>
											<h4>{detail.turns?.length ?? 0} manche(s)</h4>
										</div>
										<span>{dateTime(detail.createdAt)}</span>
									</div>
									{detail.turns?.map((turn: any) => (
										<details key={turn.id}>
											<summary>
												<b>Manche {turn.turn}</b>
												<span>{dateTime(turn.createdAt)}</span>
											</summary>
											<div>
												<small>Actions</small>
												<pre>{JSON.stringify(turn.actions, null, 2)}</pre>
												<small>Résultat</small>
												<pre>{JSON.stringify(turn.result, null, 2)}</pre>
											</div>
										</details>
									))}
								</div>
							</>
						)}
					</aside>
				)}
			</div>
		</div>
	);
}

function OpsKpi({ label, value, hint, tone }: { label: string; value: string; hint?: string | undefined; tone?: "positive" | "warning" | "danger" | undefined }) {
	return (
		<div className={`admin-ops-kpi ${tone ? `is-${tone}` : ""}`}>
			<small>{label}</small>
			<strong>{value}</strong>
			{hint && <span>{hint}</span>}
		</div>
	);
}

function ShopAdmin({ data, pending, error, onSave }: { data: any; pending: boolean; error?: string | undefined; onSave(catalog: any, reason: string): void }) {
	const catalog = data?.catalog;
	if (!catalog) return <Panel>Configuration boutique indisponible.</Panel>;

	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const packs = catalog.packs.map((pack: any) => ({
			...pack,
			name: String(form.get("pack." + pack.sku + ".name") ?? pack.name),
			description: String(form.get("pack." + pack.sku + ".description") ?? pack.description),
			price: Number(form.get("pack." + pack.sku + ".price")),
			purchaseLimit24h: Number(form.get("pack." + pack.sku + ".purchaseLimit24h")),
			maxPerPurchase: Number(form.get("pack." + pack.sku + ".maxPerPurchase")),
			cardsPerPack: Number(form.get("pack." + pack.sku + ".cardsPerPack")),
			enabled: form.get("pack." + pack.sku + ".enabled") === "true",
			featured: form.get("pack." + pack.sku + ".featured") === "true",
			dropRates: Object.fromEntries(Object.keys(rarityNames).map((rarity) => [rarity, Number(form.get("pack." + pack.sku + ".rate." + rarity))])),
		}));
		const upgrades = catalog.upgrades.map((upgrade: any) => ({
			...upgrade,
			name: String(form.get("upgrade." + upgrade.sku + ".name") ?? upgrade.name),
			description: String(form.get("upgrade." + upgrade.sku + ".description") ?? upgrade.description),
			enabled: form.get("upgrade." + upgrade.sku + ".enabled") === "true",
			levels: upgrade.levels.map((level: any, index: number) => ({
				price: Number(form.get("upgrade." + upgrade.sku + ".level." + index + ".price")),
				value: Number(form.get("upgrade." + upgrade.sku + ".level." + index + ".value")),
			})),
		}));
		const consumables = (catalog.consumables ?? []).map((item: any) => ({
			...item,
			name: String(form.get("consumable." + item.sku + ".name") ?? item.name),
			description: String(form.get("consumable." + item.sku + ".description") ?? item.description),
			price: Number(form.get("consumable." + item.sku + ".price")),
			enabled: form.get("consumable." + item.sku + ".enabled") === "true",
		}));
		onSave({ ...catalog, packs, upgrades, consumables }, String(form.get("reason") ?? ""));
	};

	return (
		<div className="admin-shop">
			<Kpis
				values={[
					["Achats / 24 h", data.stats?.purchases24h ?? 0],
					["Crédits dépensés / 24 h", formatCredits(data.stats?.spent24h ?? 0)],
				]}
			/>
			<form className="admin-shop-form" onSubmit={submit}>
				<section>
					<div className="admin-section-inline">
						<div>
							<span className="eyebrow">PACKS PAYANTS</span>
							<h3>Prix, limites et probabilités</h3>
						</div>
						<PackagePlus size={22} />
					</div>
					<div className="admin-shop-product-grid">
						{catalog.packs.map((pack: any) => (
							<Panel className="admin-shop-product" key={pack.sku}>
								<div className="admin-shop-product-head">
									<div>
										<b>{pack.name}</b>
										<small>
											{pack.packKey} · {pack.sku}
										</small>
									</div>
									<span className={"admin-tag " + (pack.enabled ? "status-active" : "status-suspended")}>{pack.enabled ? "ACTIF" : "OFF"}</span>
								</div>
								<label>
									Nom
									<input name={"pack." + pack.sku + ".name"} defaultValue={pack.name} required />
								</label>
								<label>
									Description
									<textarea name={"pack." + pack.sku + ".description"} defaultValue={pack.description} required />
								</label>
								<div className="admin-shop-fields">
									<label>
										Prix (C)
										<input name={"pack." + pack.sku + ".price"} type="number" min="1" step="1" defaultValue={pack.price} required />
									</label>
									<label>
										Limite / 24 h
										<input name={"pack." + pack.sku + ".purchaseLimit24h"} type="number" min="1" step="1" defaultValue={pack.purchaseLimit24h} required />
									</label>
									<label>
										Max / achat
										<input name={"pack." + pack.sku + ".maxPerPurchase"} type="number" min="1" step="1" defaultValue={pack.maxPerPurchase} required />
									</label>
									<label>
										Cartes / pack
										<input name={"pack." + pack.sku + ".cardsPerPack"} type="number" min="1" max="20" step="1" defaultValue={pack.cardsPerPack} required />
									</label>
									<label>
										Actif
										<select name={"pack." + pack.sku + ".enabled"} defaultValue={String(pack.enabled)}>
											<option value="true">Oui</option>
											<option value="false">Non</option>
										</select>
									</label>
									<label>
										Mis en avant
										<select name={"pack." + pack.sku + ".featured"} defaultValue={String(pack.featured)}>
											<option value="true">Oui</option>
											<option value="false">Non</option>
										</select>
									</label>
								</div>
								<div className="admin-shop-rates">
									{Object.keys(rarityNames).map((rarity) => (
										<label key={rarity}>
											{rarityNames[rarity]}
											<input
												name={"pack." + pack.sku + ".rate." + rarity}
												type="number"
												min="0"
												max="100"
												step="0.01"
												defaultValue={pack.dropRates[rarity]}
												required
											/>
										</label>
									))}
								</div>
							</Panel>
						))}
					</div>
				</section>

				<section>
					<div className="admin-section-inline">
						<div>
							<span className="eyebrow">AMÉLIORATIONS PERMANENTES</span>
							<h3>Prix et puissance par niveau</h3>
						</div>
						<Gauge size={22} />
					</div>
					<div className="admin-shop-product-grid">
						{catalog.upgrades.map((upgrade: any) => (
							<Panel className="admin-shop-product" key={upgrade.sku}>
								<div className="admin-shop-product-head">
									<div>
										<b>{upgrade.name}</b>
										<small>
											{upgrade.effect} · {upgrade.sku}
										</small>
									</div>
								</div>
								<label>
									Nom
									<input name={"upgrade." + upgrade.sku + ".name"} defaultValue={upgrade.name} required />
								</label>
								<label>
									Description
									<textarea name={"upgrade." + upgrade.sku + ".description"} defaultValue={upgrade.description} required />
								</label>
								<label>
									Actif
									<select name={"upgrade." + upgrade.sku + ".enabled"} defaultValue={String(upgrade.enabled)}>
										<option value="true">Oui</option>
										<option value="false">Non</option>
									</select>
								</label>
								<div className="admin-shop-levels">
									{upgrade.levels.map((level: any, index: number) => (
										<div key={index}>
											<strong>Niv. {index + 1}</strong>
											<label>
												Prix
												<input
													name={"upgrade." + upgrade.sku + ".level." + index + ".price"}
													type="number"
													min="1"
													step="1"
													defaultValue={level.price}
													required
												/>
											</label>
											<label>
												{upgrade.effect === "PACK_STORAGE_ADD" ? "Stockage +" : "Réduction %"}
												<input
													name={"upgrade." + upgrade.sku + ".level." + index + ".value"}
													type="number"
													min="0"
													step="0.01"
													defaultValue={level.value}
													required
												/>
											</label>
										</div>
									))}
								</div>
							</Panel>
						))}
					</div>
				</section>

				{(catalog.consumables ?? []).length > 0 && (
					<section>
						<div className="admin-section-inline">
							<div>
								<span className="eyebrow">SERVICES CONSOMMABLES</span>
								<h3>Prix et disponibilité</h3>
							</div>
							<PackagePlus size={22} />
						</div>
						<div className="admin-shop-product-grid">
							{catalog.consumables.map((item: any) => (
								<Panel className="admin-shop-product" key={item.sku}>
									<div className="admin-shop-product-head">
										<div>
											<b>{item.name}</b>
											<small>
												{item.effect} · {item.sku}
											</small>
										</div>
										<span className={"admin-tag " + (item.enabled ? "status-active" : "status-suspended")}>{item.enabled ? "ACTIF" : "OFF"}</span>
									</div>
									<label>
										Nom
										<input name={"consumable." + item.sku + ".name"} defaultValue={item.name} required />
									</label>
									<label>
										Description
										<textarea name={"consumable." + item.sku + ".description"} defaultValue={item.description} required />
									</label>
									<div className="admin-shop-fields">
										<label>
											Prix (C)
											<input name={"consumable." + item.sku + ".price"} type="number" min="1" step="1" defaultValue={item.price} required />
										</label>
										<label>
											Actif
											<select name={"consumable." + item.sku + ".enabled"} defaultValue={String(item.enabled)}>
												<option value="true">Oui</option>
												<option value="false">Non</option>
											</select>
										</label>
									</div>
								</Panel>
							))}
						</div>
					</section>
				)}

				<label className="admin-field">
					Motif
					<input name="reason" minLength={5} required placeholder="Ex. équilibrage boutique" />
				</label>
				{error && <p className="form-error">{error}</p>}
				<Button disabled={pending}>
					<ShoppingBag size={15} /> Enregistrer la boutique
				</Button>
			</form>

			<Panel className="admin-shop-recent">
				<div className="admin-section-inline">
					<h3>Derniers achats</h3>
					<span>{data.recent?.length ?? 0}</span>
				</div>
				{(data.recent ?? []).map((purchase: any) => (
					<div className="admin-shop-purchase" key={purchase.id}>
						<span>@{purchase.user?.username ?? "?"}</span>
						<b>
							{purchase.sku} × {purchase.quantity}
						</b>
						<strong>{formatCredits(purchase.totalPrice)}</strong>
						<small>{dateTime(purchase.createdAt)}</small>
					</div>
				))}
			</Panel>
		</div>
	);
}

function creditToBigInt(value: unknown): bigint {
	try {
		if (typeof value === "bigint") return value;
		if (typeof value === "number") return BigInt(Math.trunc(value));
		if (typeof value === "string" && value.trim()) {
			const [integer = "0"] = value.split(".");
			return BigInt(integer);
		}
		return 0n;
	} catch {
		return 0n;
	}
}

function creditDifference(left: unknown, right: unknown) {
	return creditToBigInt(left) - creditToBigInt(right);
}

function formatCredits(value: unknown) {
	if (value === null || value === undefined) return "0 C";
	try {
		const amount = creditToBigInt(value);
		return `${new Intl.NumberFormat("fr-FR").format(amount)} C`;
	} catch {
		return `${String(value)} C`;
	}
}

function formatSignedCredits(value: unknown) {
	const amount = creditToBigInt(value);
	const sign = amount > 0n ? "+" : "";
	return `${sign}${new Intl.NumberFormat("fr-FR").format(amount)} C`;
}

function formatInteger(value: unknown) {
	const number = Number(value ?? 0);
	return Number.isFinite(number) ? new Intl.NumberFormat("fr-FR").format(number) : "0";
}

function walletTypeLabel(type: string) {
	return (
		(
			{
				QUEST_REWARD: "Récompense quête",
				BATTLE_REWARD: "Récompense combat",
				AUCTION_HOLD: "Réserve enchère",
				AUCTION_RELEASE: "Libération enchère",
				AUCTION_PURCHASE: "Achat enchère",
				AUCTION_SALE: "Vente enchère",
				ADMIN_GRANT: "Crédit admin",
				ADMIN_REMOVE: "Débit admin",
				ACHIEVEMENT_REWARD: "Succès",
				SYSTEM_REWARD: "Récompense système",
				SHOP_PURCHASE: "Achat boutique",
			} as Record<string, string>
		)[type] ?? type
	);
}

function OpsPagination({ page, hasMore, onChange }: { page: number; hasMore: boolean; onChange(page: number): void }) {
	return (
		<div className="admin-pagination">
			<button disabled={page === 1} onClick={() => onChange(page - 1)}>
				Précédent
			</button>
			<span>Page {page}</span>
			<button disabled={!hasMore} onClick={() => onChange(page + 1)}>
				Suivant
			</button>
		</div>
	);
}

function Data({ label, value }: { label: string; value: unknown }) {
	return (
		<div>
			<small>{label}</small>
			<b>{String(value ?? "-")}</b>
		</div>
	);
}
function Kpis({ values }: { values: Array<[string, unknown]> }) {
	return (
		<div className="admin-kpis">
			{values.map(([label, value]) => (
				<Panel key={label}>
					<small>{label}</small>
					<strong>{String(value ?? "-")}</strong>
				</Panel>
			))}
		</div>
	);
}
function Pagination({ page, total, onChange }: { page: number; total: number; onChange(page: number): void }) {
	return (
		<div className="admin-pagination">
			<button disabled={page === 1} onClick={() => onChange(page - 1)}>
				Précédent
			</button>
			<span>
				Page {page} · {total} résultats
			</span>
			<button disabled={page * 30 >= total} onClick={() => onChange(page + 1)}>
				Suivant
			</button>
		</div>
	);
}
function SimpleRows({ rows, render }: { rows: any[]; render(row: any): ReactNode }) {
	return (
		<div className="admin-list">
			{rows.length ? (
				rows.map((row) => (
					<Panel className="admin-item" key={row.id}>
						{render(row)}
					</Panel>
				))
			) : (
				<Panel>Aucune donnée à afficher.</Panel>
			)}
		</div>
	);
}
function WikipediaOperations({ data, onRetry }: { data: any; onRetry(job: { id: string; name: string }): void }) {
	const scan = data.scan ?? data.scans?.[0] ?? null;
	const rejectionReasons = Object.entries(scan?.rejectionReasons ?? {}).filter(([, count]) => Number(count) > 0);
	const hydrateBusy = [...(data.hydrates?.active ?? []), ...(data.hydrates?.waiting ?? []), ...(data.hydrates?.delayed ?? [])];
	return (
		<div className="wiki-ops">
			<div className="admin-kpis wiki-catalog-kpis">
				<Panel>
					<small>Pages cataloguées</small>
					<strong>{data.catalog?.articleCount ?? 0}</strong>
				</Panel>
				<Panel>
					<small>Hydratées</small>
					<strong>{data.catalog?.hydratedCount ?? 0}</strong>
				</Panel>
				<Panel>
					<small>Avec image</small>
					<strong>{data.catalog?.imageCount ?? 0}</strong>
				</Panel>
				<Panel>
					<small>Cartes actives</small>
					<strong>{data.catalog?.activeCards ?? 0}</strong>
				</Panel>
			</div>

			<Panel className={`wiki-scan-monitor ${scan ? `is-${scan.status}` : ""}`}>
				<div className="wiki-scan-head">
					<div>
						<span className="eyebrow">SCAN CATALOGUE / PERSISTANT</span>
						<h3>
							{scan
								? scan.status === "completed"
									? "Dernier scan terminé"
									: scan.status === "failed"
										? "Dernier scan en erreur"
										: scan.status === "cancelled"
											? "Dernier scan arrêté"
											: "Scan en cours"
								: "Aucun scan enregistré"}
						</h3>
					</div>
					{scan && (
						<span className={`admin-tag status-${scan.status === "completed" ? "active" : scan.status === "failed" ? "banned" : "suspended"}`}>
							{String(scan.status).toUpperCase()}
						</span>
					)}
				</div>
				{scan ? (
					<>
						<div className="wiki-scan-numbers">
							<Data label="Lot courant" value={scan.pageNumber} />
							<Data label="Pages parcourues" value={scan.scanned} />
							<Data label="Importées" value={scan.imported} />
							<Data label="Rejetées" value={scan.rejected} />
						</div>
						<div className="wiki-scan-meta">
							<span>
								<b>ID</b> {scan.scanId}
							</span>
							<span>
								<b>Démarré</b> {dateTime(scan.startedAt)}
							</span>
							<span>
								<b>Dernière activité</b> {dateTime(scan.updatedAt)}
							</span>
							{scan.finishedAt && (
								<span>
									<b>Terminé</b> {dateTime(scan.finishedAt)}
								</span>
							)}
							{scan.cursor && (
								<span className="wiki-scan-cursor">
									<b>Curseur</b> {scan.cursor}
								</span>
							)}
						</div>
						{rejectionReasons.length > 0 && (
							<div className="wiki-rejection-grid">
								{rejectionReasons.map(([key, value]) => (
									<span key={key}>
										<b>{String(value)}</b>
										{wikipediaReason(key)}
									</span>
								))}
							</div>
						)}
						{scan.lastError && (
							<div className="wiki-scan-error">
								<ShieldAlert size={16} />
								<span>{scan.lastError}</span>
							</div>
						)}
					</>
				) : (
					<p className="muted">Lancez un scan : sa progression restera disponible ici même après avoir quitté l’administration.</p>
				)}
			</Panel>

			<div className="wiki-queue-grid">
				<Panel>
					<span className="eyebrow">HYDRATATION</span>
					<h3>
						{hydrateBusy.length} tâche{hydrateBusy.length > 1 ? "s" : ""} visible{hydrateBusy.length > 1 ? "s" : ""}
					</h3>
					<p>
						{data.hydrates?.active?.length ?? 0} active · {data.hydrates?.waiting?.length ?? 0} en attente · {data.hydrates?.delayed?.length ?? 0} en backoff
					</p>
					{hydrateBusy.slice(0, 8).map((job: any) => (
						<div className="wiki-job-line" key={job.id}>
							<span>{job.title ?? job.name}</span>
							<b>
								{job.state}
								{job.attemptsMade ? ` · essai ${job.attemptsMade + 1}/${job.attempts}` : ""}
							</b>
						</div>
					))}
				</Panel>
				<Panel>
					<span className="eyebrow">CATALOGUE</span>
					<h3>Derniers signaux</h3>
					<p>
						Dernière page ajoutée : <b>{data.catalog?.lastCatalogued?.title ?? "-"}</b>
						<br />
						Dernière hydratation : <b>{data.catalog?.lastHydrated?.title ?? "-"}</b>
					</p>
					<p className="muted">Le scan préfiltre côté API puis revalide chaque ligne juste avant insertion en base.</p>
				</Panel>
			</div>

			{(data.hydrates?.failed?.length ?? 0) > 0 && (
				<Panel className="wiki-failures">
					<div className="admin-section-inline">
						<h3>Échecs d’hydratation récents</h3>
						<span>{data.hydrates.failed.length}</span>
					</div>
					{data.hydrates.failed.map((job: any) => (
						<div className="wiki-failure-row" key={job.id}>
							<div>
								<b>{job.title ?? "Article inconnu"}</b>
								<small>{job.failedReason}</small>
							</div>
							<span>
								essais {job.attemptsMade}/{job.attempts}
							</span>
							<button onClick={() => onRetry(job)}>Relancer</button>
						</div>
					))}
				</Panel>
			)}

			{(data.scans?.length ?? 0) > 1 && (
				<div className="admin-scan-history">
					<span className="eyebrow">HISTORIQUE DES SCANS</span>
					{data.scans.slice(0, 8).map((item: any) => (
						<Panel className="admin-scan-result" key={item.scanId}>
							<div className="admin-scan-score">
								<strong>{item.imported}</strong>
								<small>importées / {item.scanned}</small>
							</div>
							<div className="admin-scan-copy">
								<b>
									Lot {item.pageNumber} · {item.status}
								</b>
								<small>
									{item.rejected} rejetées · dernière activité {dateTime(item.updatedAt)}
								</small>
							</div>
							<span className="admin-tag">{String(item.status).toUpperCase()}</span>
						</Panel>
					))}
				</div>
			)}
		</div>
	);
}

function wikipediaReason(reason: string) {
	return (
		(
			{
				"missing-page": "page absente",
				disambiguation: "homonymie",
				"empty-extract": "intro insuffisante",
				"article-too-short": "article trop court",
			} as Record<string, string>
		)[reason] ?? reason
	);
}

function Jobs({ data, onRetry }: { data: any; onRetry(job: { id: string; queue: string; name: string }): void }) {
	const scans = (data?.recentWikipedia ?? []).filter((job: any) => job.name === "catalog-page");
	return (
		<>
			<Kpis
				values={Object.entries(data?.counts ?? {}).map(([name, counts]) => [name, `${(counts as any).waiting ?? 0} en attente · ${(counts as any).failed ?? 0} échecs`])}
			/>
			{scans.length > 0 && (
				<div className="admin-scan-history">
					<span className="eyebrow">DERNIERS LOTS WIKIPÉDIA</span>
					{scans.slice(0, 8).map((job: any) => {
						const result = job.result ?? {};
						const reasons = Object.entries(result.rejectionReasons ?? {}).filter(([, count]) => Number(count) > 0);
						return (
							<Panel className="admin-scan-result" key={job.id}>
								<div className="admin-scan-score">
									<strong>{result.imported ?? 0}</strong>
									<small>acceptées / {result.scanned ?? 0}</small>
								</div>
								<div className="admin-scan-copy">
									<b>{result.rejected ?? 0} pages écartées</b>
									<small>{reasons.length ? reasons.map(([key, count]) => `${key}: ${count}`).join(" · ") : "Aucun rejet sur ce lot"}</small>
								</div>
								<span className="admin-tag">{result.next ? "SUITE PLANIFIÉE" : "FIN DU SCAN"}</span>
							</Panel>
						);
					})}
				</div>
			)}
			<SimpleRows
				rows={data?.failed ?? []}
				render={(job) => (
					<>
						<div className="admin-item-main">
							<b>
								{job.queue} · {job.name}
							</b>
							<small>{job.failedReason}</small>
						</div>
						<button onClick={() => onRetry(job)}>Relancer</button>
					</>
				)}
			/>
		</>
	);
}
function WikipediaSearch({ onHydrate }: { onHydrate(title: string): void }) {
	const [term, setTerm] = useState("");
	const search = useQuery({
		queryKey: ["admin", "wiki-search", term],
		queryFn: () => api<Array<{ pageid: number; title: string }>>(`/wikipedia/search?q=${encodeURIComponent(term)}`),
		enabled: term.trim().length >= 2,
		staleTime: 60_000,
	});
	return (
		<Panel className="admin-wiki-search">
			<h3>Ajouter un article précis</h3>
			<label className="admin-search">
				<Search size={16} />
				<input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Rechercher dans Wikipédia FR" />
			</label>
			{search.isError && <p className="form-error">{search.error.message}</p>}
			{search.data?.map((result) => (
				<div className="admin-wiki-result" key={result.pageid}>
					<span>{result.title}</span>
					<button onClick={() => onHydrate(result.title)}>Créer la carte</button>
				</div>
			))}
		</Panel>
	);
}
function dateTime(value: string | Date | null | undefined) {
	return value ? new Date(value).toLocaleString("fr-FR") : "-";
}
function dateShort(value: string | Date | null | undefined) {
	return value ? new Date(value).toLocaleDateString("fr-FR") : "-";
}
