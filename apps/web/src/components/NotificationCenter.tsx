import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Bell, CheckCheck, Swords, Users, X } from "lucide-react";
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

function relativeDate(value: string) {
	const date = new Date(value);
	const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
	if (seconds < 60) return "à l’instant";
	if (seconds < 3600) return `il y a ${Math.floor(seconds / 60)} min`;
	if (seconds < 86_400) return `il y a ${Math.floor(seconds / 3600)} h`;
	return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
}

function NotificationGlyph({ type }: { type: string }) {
	if (type.startsWith("BATTLE_")) return <Swords size={17} />;
	if (type.startsWith("FRIEND_") || type.startsWith("TRADE_") || type === "GUILD_INVITE") return <Users size={17} />;
	return <Bell size={17} />;
}

export function NotificationCenter() {
	const qc = useQueryClient();
	const navigate = useNavigate();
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
	const unread = unreadQuery.data?.count ?? notifications.filter((notification) => !notification.readAt).length;

	useEffect(() => {
		const socket = io(SOCKET_URL, { withCredentials: true });
		socket.on("notification:new", (notification: WikiNotification) => {
			let inserted = false;
			qc.setQueryData<WikiNotification[]>(["notifications"], (current = []) => {
				if (current.some((item) => item.id === notification.id)) return current;
				inserted = true;
				return [notification, ...current].slice(0, 100);
			});
			if (inserted && !notification.readAt) {
				qc.setQueryData<{ count: number }>(["notifications", "unread-count"], (current) => ({ count: (current?.count ?? 0) + 1 }));
			}
			void qc.invalidateQueries({ queryKey: ["social"] });
			playTone("tap");
		});
		return () => {
			socket.disconnect();
		};
	}, [qc]);

	async function markRead(id: string) {
		const wasUnread = qc.getQueryData<WikiNotification[]>(["notifications"])?.some((notification) => notification.id === id && !notification.readAt) ?? false;
		await api(`/notifications/${id}/read`, { method: "POST", body: "{}" });
		qc.setQueryData<WikiNotification[]>(["notifications"], (current = []) =>
			current.map((notification) => (notification.id === id ? { ...notification, readAt: notification.readAt ?? new Date().toISOString() } : notification))
		);
		if (wasUnread) {
			qc.setQueryData<{ count: number }>(["notifications", "unread-count"], (current) => ({ count: Math.max(0, (current?.count ?? 1) - 1) }));
		}
	}

	async function markAllRead() {
		await api("/notifications/read-all", { method: "POST", body: "{}" });
		const now = new Date().toISOString();
		qc.setQueryData<WikiNotification[]>(["notifications"], (current = []) =>
			current.map((notification) => ({ ...notification, readAt: notification.readAt ?? now }))
		);
		qc.setQueryData(["notifications", "unread-count"], { count: 0 });
	}

	async function openNotification(notification: WikiNotification) {
		if (!notification.readAt) await markRead(notification.id);
		setOpen(false);
		const metadata = notification.metadata ?? {};
		if (notification.type.startsWith("BATTLE_") && typeof metadata.battleId === "string") {
			await navigate({ to: "/battle/$id", params: { id: metadata.battleId } });
			return;
		}
		if (notification.type.startsWith("FRIEND_") || notification.type.startsWith("TRADE_")) {
			await navigate({ to: "/friends" });
			return;
		}
		if (notification.type === "GUILD_INVITE") await navigate({ to: "/guilds" });
	}

	return (
		<div className="notification-center">
			<button
				type="button"
				className={open ? "notification-trigger active" : "notification-trigger"}
				onClick={() => {
					playTone("tap");
					setOpen((value) => !value);
				}}
				aria-label={unread ? `${unread} notification${unread > 1 ? "s" : ""} non lue${unread > 1 ? "s" : ""}` : "Notifications"}
				aria-expanded={open}
				title="Notifications">
				<Bell size={18} />
				{unread > 0 && <span className="notification-badge">{unread > 99 ? "99+" : unread}</span>}
			</button>

			{open && (
				<section className="notification-popover" aria-label="Centre de notifications">
					<header>
						<div>
							<span>ACTIVITÉ</span>
							<h2>Notifications</h2>
						</div>
						<div className="notification-head-actions">
							{unread > 0 && (
								<button type="button" onClick={() => void markAllRead()} title="Tout marquer comme lu">
									<CheckCheck size={17} />
								</button>
							)}
							<button type="button" onClick={() => setOpen(false)} aria-label="Fermer">
								<X size={17} />
							</button>
						</div>
					</header>

					<div className="notification-list">
						{notifications.length ? (
							notifications.slice(0, 30).map((notification) => (
								<button
									type="button"
									key={notification.id}
									className={notification.readAt ? "notification-item" : "notification-item unread"}
									onClick={() => void openNotification(notification)}>
									<span className="notification-icon">
										<NotificationGlyph type={notification.type} />
									</span>
									<span className="notification-copy">
										<strong>{notification.title}</strong>
										<small>{notification.body}</small>
										<time>{relativeDate(notification.createdAt)}</time>
									</span>
									{!notification.readAt && <i aria-label="Non lue" />}
								</button>
							))
						) : (
							<div className="notification-empty">
								<Bell size={22} />
								<strong>Tout est calme</strong>
								<span>Les demandes, échanges et défis apparaîtront ici.</span>
							</div>
						)}
					</div>
				</section>
			)}
		</div>
	);
}
