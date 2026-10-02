import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronLeft, ChevronRight, CreditCard, Flag, Inbox, MessageCircle, Search, ShieldAlert, User, UserCheck, XCircle } from "lucide-react";
import { api } from "../lib/api";
import { Button, Panel } from "./ui";

type ReportStatus = "OPEN" | "IN_REVIEW" | "RESOLVED" | "DISMISSED";
type ReportTarget = "CARD" | "PROFILE" | "MESSAGE";

type QueueReport = {
	id: string;
	targetType: ReportTarget;
	targetId: string;
	targetLabel?: string | null;
	targetOwnerId?: string | null;
	reason: string;
	details?: string | null;
	status: ReportStatus;
	priority: number;
	assignedAdminId?: string | null;
	createdAt: string;
	updatedAt: string;
	reporter: { id: string; username: string };
	targetOwner?: { id: string; username: string; status: string } | null;
	assignedAdmin?: { id: string; username: string } | null;
};

type QueuePayload = {
	items: QueueReport[];
	total: number;
	page: number;
	limit: number;
	stats: {
		byStatus: Array<{ status: ReportStatus; _count: { _all: number } }>;
		byType: Array<{ targetType: ReportTarget; _count: { _all: number } }>;
	};
};

type ReportDetail = QueueReport & {
	snapshot: any;
	resolution?: string | null;
	resolvedAt?: string | null;
	reporter: { id: string; username: string; email: string };
	targetOwner?: { id: string; username: string; status: string; role: string } | null;
};

const statusLabels: Record<ReportStatus, string> = {
	OPEN: "À traiter",
	IN_REVIEW: "En cours",
	RESOLVED: "Résolu",
	DISMISSED: "Classé",
};

const typeLabels: Record<ReportTarget, string> = {
	CARD: "Carte",
	PROFILE: "Profil",
	MESSAGE: "Message",
};

const reasonLabels: Record<string, string> = {
	SPAM: "Spam",
	OFFENSIVE: "Offensant",
	HATE: "Haine / discrimination",
	HARASSMENT: "Harcèlement",
	IMPERSONATION: "Usurpation",
	SEXUAL: "Sexuel inapproprié",
	SCAM: "Arnaque",
	MISLEADING: "Trompeur",
	COPYRIGHT: "Propriété intellectuelle",
	OTHER: "Autre",
};

function relativeDate(value: string) {
	const delta = Date.now() - new Date(value).getTime();
	const minutes = Math.max(0, Math.round(delta / 60_000));
	if (minutes < 60) return `il y a ${minutes} min`;
	const hours = Math.round(minutes / 60);
	if (hours < 48) return `il y a ${hours} h`;
	return new Date(value).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}

function reportTitle(report: QueueReport) {
	if (report.targetLabel) return report.targetLabel;
	if (report.targetOwner?.username) return `@${report.targetOwner.username}`;
	return `${typeLabels[report.targetType]} · ${report.targetId.slice(0, 8)}`;
}

export function AdminModerationPanel({ onOpenUser, onOpenCard }: { onOpenUser(id: string): void; onOpenCard(id: string): void }) {
	const qc = useQueryClient();
	const [status, setStatus] = useState<ReportStatus | "">("OPEN");
	const [targetType, setTargetType] = useState<ReportTarget | "">("");
	const [assignment, setAssignment] = useState<"all" | "mine" | "unassigned">("all");
	const [search, setSearch] = useState("");
	const [page, setPage] = useState(1);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [actionReason, setActionReason] = useState("");
	const [renameValue, setRenameValue] = useState("");
	const [resolution, setResolution] = useState("");
	const [notice, setNotice] = useState("");

	const params = useMemo(() => {
		const query = new URLSearchParams({ page: String(page), limit: "50", assignment });
		if (status) query.set("status", status);
		if (targetType) query.set("targetType", targetType);
		if (search.trim()) query.set("q", search.trim());
		return query.toString();
	}, [assignment, page, search, status, targetType]);

	const reports = useQuery({
		queryKey: ["admin", "moderation", "reports", params],
		queryFn: () => api<QueuePayload>(`/admin/reports?${params}`),
		refetchInterval: status === "OPEN" || status === "IN_REVIEW" ? 15_000 : false,
	});
	const detail = useQuery({
		queryKey: ["admin", "moderation", "report", selectedId],
		queryFn: () => api<ReportDetail>(`/admin/reports/${selectedId}`),
		enabled: Boolean(selectedId),
	});

	useEffect(() => {
		if (!detail.data) return;
		setActionReason(`Action de modération liée au signalement ${detail.data.id.slice(0, 8)}`);
		setResolution(detail.data.resolution ?? "");
		setRenameValue(detail.data.targetOwner?.username ?? "");
	}, [detail.data?.id]);

	const mutation = useMutation({
		mutationFn: ({ path, method, body }: { path: string; method: "POST" | "PATCH" | "DELETE"; body?: Record<string, unknown> }) =>
			api(path, { method, body: JSON.stringify(body ?? {}) }),
		onSuccess: async () => {
			setNotice("Action enregistrée et journalisée.");
			await Promise.all([
				qc.invalidateQueries({ queryKey: ["admin", "moderation"] }),
				qc.invalidateQueries({ queryKey: ["admin", "user-detail"] }),
				qc.invalidateQueries({ queryKey: ["admin", "card-detail"] }),
			]);
		},
	});

	async function run(path: string, method: "POST" | "PATCH" | "DELETE", body?: Record<string, unknown>) {
		setNotice("");
		await mutation.mutateAsync(body === undefined ? { path, method } : { path, method, body });
	}

	async function closeReport(nextStatus: "RESOLVED" | "DISMISSED") {
		if (!selectedId) return;
		await run(`/admin/reports/${selectedId}`, "PATCH", {
			status: nextStatus,
			resolution: resolution.trim() || (nextStatus === "RESOLVED" ? "Votre signalement a été examiné et traité." : "Votre signalement a été examiné et classé sans suite."),
		});
	}

	const rows = reports.data?.items ?? [];
	const current = detail.data;
	const snapshot = current?.snapshot;
	const context = Array.isArray(snapshot?.context) ? snapshot.context : [];
	const reasonReady = actionReason.trim().length >= 5;
	const totalPages = Math.max(1, Math.ceil((reports.data?.total ?? 0) / 50));

	return (
		<div className="moderation-console">
			<div className="moderation-toolbar">
				<label className="admin-search moderation-search">
					<Search size={15} />
					<input
						value={search}
						onChange={(event) => {
							setSearch(event.target.value);
							setPage(1);
						}}
						placeholder="Pseudo ou identifiant"
						aria-label="Rechercher un signalement"
					/>
				</label>
				<label>
					Statut
					<select
						value={status}
						onChange={(event) => {
							setStatus(event.target.value as ReportStatus | "");
							setPage(1);
						}}>
						<option value="">Tous</option>
						<option value="OPEN">À traiter</option>
						<option value="IN_REVIEW">En cours</option>
						<option value="RESOLVED">Résolus</option>
						<option value="DISMISSED">Classés</option>
					</select>
				</label>
				<label>
					Type
					<select
						value={targetType}
						onChange={(event) => {
							setTargetType(event.target.value as ReportTarget | "");
							setPage(1);
						}}>
						<option value="">Tous</option>
						<option value="PROFILE">Profils</option>
						<option value="MESSAGE">Messages</option>
						<option value="CARD">Cartes</option>
					</select>
				</label>
				<label>
					Attribution
					<select
						value={assignment}
						onChange={(event) => {
							setAssignment(event.target.value as typeof assignment);
							setPage(1);
						}}>
						<option value="all">Toute l’équipe</option>
						<option value="mine">Mes dossiers</option>
						<option value="unassigned">Non assignés</option>
					</select>
				</label>
			</div>

			<div className="moderation-kpis">
				{(["OPEN", "IN_REVIEW", "RESOLVED", "DISMISSED"] as const).map((key) => (
					<button
						key={key}
						className={status === key ? "active" : ""}
						onClick={() => {
							setStatus(key);
							setPage(1);
						}}>
						<span>{statusLabels[key]}</span>
						<strong>{reports.data?.stats.byStatus.find((item) => item.status === key)?._count._all ?? 0}</strong>
					</button>
				))}
			</div>

			{notice && (
				<p className="admin-notice" role="status">
					{notice}
				</p>
			)}
			{mutation.isError && (
				<p className="form-error" role="alert">
					{mutation.error.message}
				</p>
			)}

			<div className={`moderation-workspace ${selectedId ? "has-detail" : ""}`}>
				<section className="moderation-queue" aria-label="File de signalements">
					<div className="moderation-queue-head">
						<div>
							<span className="eyebrow">QUEUE / {reports.data?.total ?? 0}</span>
							<h3>Signalements</h3>
						</div>
						<Inbox size={20} />
					</div>
					{reports.isLoading && <Panel>Chargement de la file…</Panel>}
					{reports.isError && (
						<Panel>
							<p className="form-error">{reports.error.message}</p>
						</Panel>
					)}
					{!reports.isLoading && !rows.length && (
						<Panel className="moderation-empty">
							<CheckCircle2 size={23} />
							<b>Aucun dossier dans cette vue</b>
						</Panel>
					)}
					<div className="moderation-report-list">
						{rows.map((report) => (
							<button key={report.id} className={`moderation-report-row ${selectedId === report.id ? "selected" : ""}`} onClick={() => setSelectedId(report.id)}>
								<span className={`moderation-target-icon type-${report.targetType.toLowerCase()}`}>
									{report.targetType === "PROFILE" ? (
										<User size={16} />
									) : report.targetType === "MESSAGE" ? (
										<MessageCircle size={16} />
									) : (
										<CreditCard size={16} />
									)}
								</span>
								<span className="moderation-row-copy">
									<span>
										<b>{reasonLabels[report.reason] ?? report.reason}</b>
										<small>{reportTitle(report)}</small>
									</span>
									<small>{report.details || `Signalé par @${report.reporter.username}`}</small>
									<em>
										{relativeDate(report.createdAt)} · {report.assignedAdmin ? `@${report.assignedAdmin.username}` : "non assigné"}
									</em>
								</span>
								<span className={`moderation-priority p${report.priority}`}>P{report.priority}</span>
							</button>
						))}
					</div>
					<div className="moderation-pagination">
						<button disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
							<ChevronLeft size={15} />
						</button>
						<span>
							{page} / {totalPages}
						</span>
						<button disabled={page >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>
							<ChevronRight size={15} />
						</button>
					</div>
				</section>

				{selectedId && (
					<aside className="moderation-case">
						{detail.isLoading && <Panel>Ouverture du dossier…</Panel>}
						{detail.isError && (
							<Panel>
								<p className="form-error">{detail.error.message}</p>
							</Panel>
						)}
						{current && (
							<>
								<header className="moderation-case-head">
									<div>
										<span className="eyebrow">DOSSIER {current.id.slice(0, 8)}</span>
										<h3>{reasonLabels[current.reason] ?? current.reason}</h3>
										<p>
											{typeLabels[current.targetType]} · signalé par <b>@{current.reporter.username}</b> · {relativeDate(current.createdAt)}
										</p>
									</div>
									<button onClick={() => setSelectedId(null)} aria-label="Fermer le dossier">
										<XCircle size={19} />
									</button>
								</header>

								<div className="moderation-case-status">
									<span className={`report-status status-${current.status.toLowerCase()}`}>{statusLabels[current.status]}</span>
									<label>
										Priorité
										<select
											value={current.priority}
											onChange={(event) => void run(`/admin/reports/${current.id}`, "PATCH", { priority: Number(event.target.value) })}>
											<option value={0}>P0 · normale</option>
											<option value={1}>P1 · importante</option>
											<option value={2}>P2 · urgente</option>
											<option value={3}>P3 · critique</option>
										</select>
									</label>
									{!current.assignedAdminId && current.status !== "RESOLVED" && current.status !== "DISMISSED" && (
										<Button onClick={() => void run(`/admin/reports/${current.id}/claim`, "POST")}>
											<UserCheck size={15} /> Prendre en charge
										</Button>
									)}
									{current.assignedAdmin && <span className="moderation-assignee">Assigné à @{current.assignedAdmin.username}</span>}
								</div>

								{current.details && <blockquote className="moderation-reporter-note">{current.details}</blockquote>}

								<section className="moderation-evidence">
									<div className="moderation-section-title">
										<ShieldAlert size={16} />
										<b>Éléments signalés</b>
									</div>
									{current.targetType === "PROFILE" && snapshot?.user && (
										<div className="moderation-profile-evidence">
											<div>
												<b>@{snapshot.user.username}</b>
												<span>
													{snapshot.user.role} · {snapshot.user.status} · niv. {snapshot.user.level}
												</span>
											</div>
											{snapshot.user.avatarUrl && <img src={snapshot.user.avatarUrl} alt="" />}
											<small>{snapshot.user.showcase?.length ?? 0} carte(s) dans la vitrine au moment du signalement</small>
										</div>
									)}
									{current.targetType === "CARD" && snapshot?.card && (
										<div className="moderation-card-evidence">
											<b>{snapshot.card.title}</b>
											<p>{snapshot.card.description || "Sans description"}</p>
											<span>
												{snapshot.card.rarity} · PWR {snapshot.card.power}
											</span>
										</div>
									)}
									{current.targetType === "MESSAGE" && snapshot?.message && (
										<>
											<div className="moderation-reported-message">
												<span>
													@{snapshot.message.senderUsername} → @{snapshot.message.recipientUsername}
												</span>
												<p>{snapshot.message.body}</p>
												<time>{new Date(snapshot.message.createdAt).toLocaleString("fr-FR")}</time>
											</div>
											<details className="moderation-context" open>
												<summary>Contexte précédent · jusqu’à 24 h ({context.length} messages)</summary>
												<div>
													{context.map((message: any) => (
														<article className={message.id === snapshot.message.id ? "reported" : ""} key={message.id}>
															<b>@{message.senderUsername}</b>
															<p>{message.body}</p>
															<time>{new Date(message.createdAt).toLocaleString("fr-FR")}</time>
														</article>
													))}
												</div>
											</details>
										</>
									)}
								</section>

								<section className="moderation-actions">
									<div className="moderation-section-title">
										<Flag size={16} />
										<b>Actions de modération</b>
									</div>
									<label>
										Motif journalisé
										<input maxLength={500} value={actionReason} onChange={(event) => setActionReason(event.target.value)} />
									</label>

									{current.targetType === "PROFILE" && current.targetOwnerId && (
										<div className="moderation-action-stack">
											<button onClick={() => onOpenUser(current.targetOwnerId!)}>
												<User size={15} /> Ouvrir la fiche complète
											</button>
											<div className="moderation-inline-action">
												<input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={24} aria-label="Nouveau pseudo" />
												<button
													disabled={!reasonReady || renameValue.trim().length < 3}
													onClick={() =>
														void run(`/admin/users/${current.targetOwnerId}`, "PATCH", { username: renameValue.trim(), reason: actionReason.trim() })
													}>
													Renommer
												</button>
											</div>
											<button
												disabled={!reasonReady}
												onClick={() => void run(`/admin/users/${current.targetOwnerId}`, "PATCH", { avatarUrl: null, reason: actionReason.trim() })}>
												Retirer la photo de profil
											</button>
											<button
												disabled={!reasonReady}
												onClick={() => void run(`/admin/users/${current.targetOwnerId}/reset-showcase`, "POST", { reason: actionReason.trim() })}>
												Réinitialiser la vitrine
											</button>
										</div>
									)}
									{current.targetType === "CARD" && (
										<div className="moderation-action-stack">
											<button onClick={() => onOpenCard(current.targetId)}>
												<CreditCard size={15} /> Ouvrir et modifier la carte
											</button>
										</div>
									)}
									{current.targetType === "MESSAGE" && snapshot?.message && (
										<div className="moderation-action-stack">
											<div className="moderation-profile-links">
												<button onClick={() => onOpenUser(snapshot.message.senderId)}>Profil de @{snapshot.message.senderUsername}</button>
												<button onClick={() => onOpenUser(snapshot.message.recipientId)}>Profil de @{snapshot.message.recipientUsername}</button>
											</div>
											<button
												className="danger"
												disabled={!reasonReady}
												onClick={() => void run(`/admin/messages/${snapshot.message.id}`, "DELETE", { reason: actionReason.trim() })}>
												Supprimer le message encore présent
											</button>
										</div>
									)}
								</section>

								<section className="moderation-resolution">
									<label>
										Note de résolution
										<small className="moderation-resolution-help">Cette réponse sera envoyée à l’auteur du signalement lors de la clôture.</small>
										<textarea
											maxLength={1000}
											rows={3}
											value={resolution}
											onChange={(event) => setResolution(event.target.value)}
											placeholder="Réponse à envoyer au joueur, action prise, justification…"
										/>
									</label>
									<div>
										{current.status === "RESOLVED" || current.status === "DISMISSED" ? (
											<Button onClick={() => void run(`/admin/reports/${current.id}`, "PATCH", { status: "OPEN", resolution: null })}>
												Réouvrir le dossier
											</Button>
										) : (
											<>
												<button onClick={() => void closeReport("DISMISSED")}>
													<XCircle size={15} /> Classer sans action
												</button>
												<Button onClick={() => void closeReport("RESOLVED")}>
													<CheckCircle2 size={15} /> Marquer traité
												</Button>
											</>
										)}
									</div>
								</section>
							</>
						)}
					</aside>
				)}
			</div>
		</div>
	);
}
