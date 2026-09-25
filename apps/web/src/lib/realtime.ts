import { io, type Socket } from "socket.io-client";
import { SOCKET_URL } from "./api";
import { SESSION_REFRESH_EVENT, SESSION_REFRESH_STORAGE_KEY } from "./auth-session";

let socket: Socket | null = null;

export const BACKGROUND_RESYNC_MS = 5 * 60_000;

function reconnectAfterSessionRefresh() {
	if (!socket) return;
	socket.disconnect();
	socket.connect();
}

if (typeof window !== "undefined") {
	window.addEventListener(SESSION_REFRESH_EVENT, reconnectAfterSessionRefresh);
	window.addEventListener("storage", (event) => {
		if (event.key === SESSION_REFRESH_STORAGE_KEY) reconnectAfterSessionRefresh();
	});
}

export function getRealtimeSocket(): Socket {
	if (!socket) {
		socket = io(SOCKET_URL, {
			withCredentials: true,
			transports: ["websocket"],
			reconnection: true,
			reconnectionDelay: 1_000,
			reconnectionDelayMax: 10_000,
		});
	}
	return socket;
}

export function disconnectRealtimeSocket() {
	if (!socket) return;
	socket.disconnect();
	socket = null;
}
