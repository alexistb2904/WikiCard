import type { Server as SocketIOServer } from "socket.io";

let io: SocketIOServer | null = null;

export function bindRealtimeServer(server: SocketIOServer | null) {
	io = server;
}

export function emitToUser(userId: string, event: string, payload: unknown) {
	io?.to(`user:${userId}`).emit(event, payload);
}

export function emitToBattle(battleId: string, event: string, payload: unknown) {
	io?.to(`battle:${battleId}`).emit(event, payload);
}

export function emitToAll(event: string, payload: unknown) {
	io?.emit(event, payload);
}

export function disconnectUserSockets(userId: string) {
	io?.in(`user:${userId}`).disconnectSockets(true);
}
