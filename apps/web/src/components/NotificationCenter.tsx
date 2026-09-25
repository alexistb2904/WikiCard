import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Bell, CheckCheck, Gavel, Sparkles, Swords, Users, X } from "lucide-react";
import { createPortal } from "react-dom";
import { io } from "socket.io-client";
import { api, SOCKET_URL } from "../lib/api";
import { playTone } from "../stores/audio";

export interface WikiNotification {
	id: string;
	type: string;
	title: string;
	body: string;
	metadata?: Record<string, unknown> | null;
	readAt: string | null;
	createdAt: string;
}

type NotificationKind = "social" | "battle" | "quest" | "market" | "system";

function relativeDate(value: string) {
	const date = new Date(value);
	const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
	if (seconds < 60) return "À l’instant";
	if (seconds < 3600) return `Il y a ${Math.floor(seconds / 60)} min`;
	if (seconds < 86_400) return `Il y a ${Math.floor(seconds / 3600)} h`;
	if (seconds < 172_800) return "Hier";
	return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
}

function notificationKind(type: string): NotificationKind {
	if (type.startsWith("BATTLE_")) return "battle";
	if (type.startsWith("QUEST_")) return "quest";
	if (type.startsWith("AUCTION_") || type.startsWith("MARKET_")) return "market";
	if (type.startsWith("FRIEND_") || type.startsWith("TRADE_") || type.startsWith("GUILD_")) return "social";
	return "system";
}

function NotificationGlyph({ type }: { type: string }) {
	switch (notificationKind(type)) {
		case "battle":
			return <Swords size={16} />;
		case "quest":
			return <Sparkles size={16} />;
		case "market":
			return <Gavel size={16} />;
		case "social":
			return <Users size={16} />;
		default:
			return <Bell size={16} />;
	}
}

function battleNotificationIsInView(notification: WikiNotification) {
	if (typeof window === "undefined" || !notification.type.startsWith("BATTLE_")) return false;
	const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
	if (pathname === "/battle") return true;
	const battleId = notification.metadata?.battleId;
	return typeof battleId === "string" && pathname === `/battle/${battleId}`;
}

interface NotificationCenterProps {
	realtime?: boolean;
	variant?: "desktop" | "mobile";
}

export function NotificationCenter({ realtime = true, variant = "desktop" }: NotificationCenterProps = {}) {
	const qc = useQueryClient();
	const navigate = useNavigate();
	const rootRef = useRef<HTMLDivElement>(null);
	const popoverRef = useRef<HTMLElement>(null);
	const [open, setOpen] = useState(false);

	const query = useQuery({
		queryKey: ["notifications"],
		queryFn: () => api<WikiNotification[]>("/notifications"),
		refetchInterval: 30_000,
		staleTime: 5_000,
	});
	const unreadQuery = useQuery({
		queryKey: ["notifications", "unread-count"],
		queryFn: () => api<{ count: number }>("/notifications/unread-count"),
		refetchInterval: 30_000,
		staleTime: 5_000,
	});

	const notifications = query.data ?? [];
	const unread = unreadQuery.data?.count ?? notifications.length;

	useEffect(() => {
		if (!realtime) return;
		const socket = io(SOCKET_URL, { withCredentials: true });
		socket.on("notification:new", (notification: WikiNotification) => {
			const alreadyVisible = battleNotificationIsInView(notification);
			const shouldDisplay = !notification.readAt && !alreadyVisible;
			let inserted = false;
			if (shouldDisplay) {
				qc.setQueryData<WikiNotification[]>(["notifications"], (current = []) => {
					if (current.some((item) => item.id === notification.id)) return current;
					inserted = true;
					return [notification, ...current].slice(0, 100);
				});
				if (inserted) {
					qc.setQueryData<{ count: number }>(["notifications", "unread-count"], (current) => ({ count: (current?.count ?? 0) + 1 }));
				}
			}
			if (alreadyVisible && !notification.readAt) {
				void api(`/notifications/${notification.id}/read`, { method: "POST", body: "{}" }).catch(() => {
					void qc.invalidateQueries({ queryKey: ["notifications"] });
					void qc.invalidateQueries({ queryKey: ["notifications", "unread-count"] });
				});
			}
			if (notification.type.startsWith("BATTLE_")) {
				void qc.invalidateQueries({ queryKey: ["battles"] });
				const battleId = notification.metadata?.battleId;
				if (typeof battleId === "string") void qc.invalidateQueries({ queryKey: ["battle", battleId] });
			}
			void qc.invalidateQueries({ queryKey: ["social"] });
			if (inserted && !alreadyVisible) playTone("tap");
		});
		const popover = open ? (
		<section
					ref={popoverRef}
					className={variant === "mobile" ? "notification-popover notification-popover-mobile" : "notification-popover"}
					aria-label="Centre de notifications">
							<div className="notification-popover-cap" aria-hidden="true" />
							<header className="notification-header">
								<div className="notification-title">
									<span className="notification-title-icon">
										<Bell size={17} />
									</span>
									<div>
										<small>ACTIVITÉ</small>
										<h2>Notifications</h2>
									</div>
								</div>
								<div className="notification-head-actions">
									{unread > 0 && (
										<button type="button" className="notification-mark-all" onClick={() => void clearAllNotifications()} title="Effacer toutes les notifications">
											<CheckCheck size={15} />
											<span>Tout effacer</span>
										</button>
									)}
									<button type="button" className="notification-close" onClick={() => setOpen(false)} aria-label="Fermer">
										<X size={16} />
									</button>
								</div>
							</header>
		
							<div className="notification-toolbar notification-toolbar-simple">
								<strong>{unread > 0 ? `${unread} notification${unread > 1 ? "s" : ""} à consulter` : "Vous êtes à jour"}</strong>
								<p>Une notification disparaît après consultation.</p>
							</div>
		
							<div className="notification-list">
								{notifications.length ? (
									notifications.slice(0, 50).map((notification) => {
										const kind = notificationKind(notification.type);
										return (
											<button
												type="button"
												key={notification.id}
												className={`notification-item unread kind-${kind}`}
												onClick={() => void openNotification(notification)}>
												<span className="notification-icon">
													<NotificationGlyph type={notification.type} />
												</span>
												<span className="notification-copy">
													<span className="notification-item-title">
														<strong>{notification.title}</strong>
														<i>Nouvelle</i>
													</span>
													<small>{notification.body}</small>
													<time>{relativeDate(notification.createdAt)}</time>
												</span>
												<span className="notification-item-edge" aria-hidden="true" />
											</button>
										);
									})
								) : (
									<div className="notification-empty">
										<span><CheckCheck size={21} /></span>
										<strong>Aucune notification</strong>
										<p>Les demandes, échanges, quêtes et combats apparaîtront ici jusqu’à leur consultation.</p>
									</div>
								)}
							</div>
		
							<footer className="notification-footer">
								<span>Les notifications consultées sont supprimées.</span>
								<strong>{notifications.length} en attente</strong>
							</footer>
						</section>
	) : null;

	return () => {
			socket.disconnect();
		};
	}, [qc, realtime]);

	useEffect(() => {
		if (!open) return;
		const closeFromOutside = (event: PointerEvent) => {
			const target = event.target as Node;
			if (rootRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
			setOpen(false);
		};
		const closeFromEscape = (event: KeyboardEvent) => {
			if (event.key === "Escape") setOpen(false);
		};
		document.addEventListener("pointerdown", closeFromOutside);
		window.addEventListener("keydown", closeFromEscape);
		return () => {
			document.removeEventListener("pointerdown", closeFromOutside);
			window.removeEventListener("keydown", closeFromEscape);
		};
	}, [open]);

	async function consumeNotification(id: string) {
		const cached = qc.getQueryData<WikiNotification[]>(["notifications"]) ?? [];
		if (!cached.some((notification) => notification.id === id)) return;

		qc.setQueryData<WikiNotification[]>(["notifications"], (current = []) => current.filter((notification) => notification.id !== id));
		qc.setQueryData<{ count: number }>(["notifications", "unread-count"], (current) => ({
			count: Math.max(0, (current?.count ?? 1) - 1),
		}));

		try {
			await api(`/notifications/${id}/read`, { method: "POST", body: "{}" });
		} catch (error) {
			qc.setQueryData<WikiNotification[]>(["notifications"], cached);
			void qc.invalidateQueries({ queryKey: ["notifications", "unread-count"] });
			throw error;
		}
	}

	async function clearAllNotifications() {
		if (notifications.length === 0 && unread === 0) return;
		const cached = qc.getQueryData<WikiNotification[]>(["notifications"]) ?? [];
		qc.setQueryData<WikiNotification[]>(["notifications"], []);
		qc.setQueryData(["notifications", "unread-count"], { count: 0 });

		try {
			await api("/notifications/read-all", { method: "POST", body: "{}" });
		} catch (error) {
			qc.setQueryData(["notifications"], cached);
			void qc.invalidateQueries({ queryKey: ["notifications", "unread-count"] });
			throw error;
		}
	}

	async function openNotification(notification: WikiNotification) {
		await consumeNotification(notification.id);
		const metadata = notification.metadata ?? {};

		if (notification.type.startsWith("BATTLE_") && typeof metadata.battleId === "string") {
			setOpen(false);
			await navigate({ to: "/battle/$id", params: { id: metadata.battleId } });
			return;
		}
		if (notification.type.startsWith("FRIEND_") || notification.type.startsWith("TRADE_")) {
			setOpen(false);
			await navigate({ to: "/friends" });
			return;
		}
		if (notification.type.startsWith("GUILD_")) {
			setOpen(false);
			await navigate({ to: "/guilds" });
			return;
		}
		if (notification.type.startsWith("QUEST_")) {
			setOpen(false);
			await navigate({ to: "/quests" });
			return;
		}
		if (notification.type.startsWith("AUCTION_") || notification.type.startsWith("MARKET_")) {
			setOpen(false);
			await navigate({ to: "/market" });
		}
	}

	return (
		<div className={`notification-center notification-center-${variant}`} ref={rootRef}>
			<button
				type="button"
				className={open ? "notification-trigger active" : "notification-trigger"}
				data-has-unread={unread > 0 ? "true" : "false"}
				onClick={() => {
					playTone("tap");
					setOpen((value) => !value);
				}}
				aria-label={unread ? `${unread} notification${unread > 1 ? "s" : ""} non lue${unread > 1 ? "s" : ""}` : "Notifications"}
				aria-expanded={open}
				title="Notifications">
				<Bell size={17} />
				<span className="notification-trigger-label">Notifs</span>
				{unread > 0 && <span className="notification-badge">{unread > 99 ? "99+" : unread}</span>}
			</button>

			{variant === "mobile" && popover && typeof document !== "undefined" ? createPortal(popover, document.body) : popover}
		</div>
	);
}
