import { io, type Socket } from "socket.io-client";
import { SOCKET_URL } from "./api";

let socket: Socket | null = null;
let consumers = 0;

export function acquireRealtimeSocket(): Socket {
	consumers += 1;
	if (!socket) {
		socket = io(SOCKET_URL, {
			withCredentials: true,
			autoConnect: true,
		});
	} else if (!socket.connected) {
		socket.connect();
	}
	return socket;
}

export function releaseRealtimeSocket() {
	consumers = Math.max(0, consumers - 1);
	if (consumers !== 0 || !socket) return;
	socket.disconnect();
	socket = null;
}
