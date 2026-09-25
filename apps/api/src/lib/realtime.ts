import type { Server as SocketIOServer } from "socket.io";
import { redis } from "./redis.js";

let io: SocketIOServer | null = null;

export const REALTIME_REDIS_CHANNEL = "wikicard:realtime:v1";

type RealtimeEnvelope = {
	scope: "user" | "battle" | "market" | "all";
	target?: string;
	event: string;
	payload: unknown;
};

export function bindRealtimeServer(server: SocketIOServer | null) {
	io = server;
}

function publishFallback(envelope: RealtimeEnvelope) {
	void redis
		.publish(
			REALTIME_REDIS_CHANNEL,
			JSON.stringify(envelope, (_key, value) => (typeof value === "bigint" ? value.toString() : value)),
		)
		.catch(() => undefined);
}

function emitEnvelope(envelope: RealtimeEnvelope) {
	if (!io) {
		publishFallback(envelope);
		return;
	}
	if (envelope.scope === "all") {
		io.emit(envelope.event, envelope.payload);
		return;
	}
	const room =
		envelope.scope === "market"
			? "market"
			: envelope.scope === "user"
				? `user:${envelope.target}`
				: `battle:${envelope.target}`;
	io.to(room).emit(envelope.event, envelope.payload);
}

export function dispatchRedisRealtimeMessage(message: string) {
	if (!io) return;
	try {
		const envelope = JSON.parse(message) as RealtimeEnvelope;
		if (!envelope || typeof envelope.event !== "string") return;
		if (envelope.scope === "all") {
			io.local.emit(envelope.event, envelope.payload);
			return;
		}
		if (!["user", "battle", "market"].includes(envelope.scope)) return;
		if (envelope.scope !== "market" && typeof envelope.target !== "string") return;
		const room =
			envelope.scope === "market"
				? "market"
				: envelope.scope === "user"
					? `user:${envelope.target}`
					: `battle:${envelope.target}`;
		io.local.to(room).emit(envelope.event, envelope.payload);
	} catch {
		// Malformed pub/sub messages are ignored; durable state remains in PostgreSQL.
	}
}

export function emitToUser(userId: string, event: string, payload: unknown) {
	emitEnvelope({ scope: "user", target: userId, event, payload });
}

export function emitToBattle(battleId: string, event: string, payload: unknown) {
	emitEnvelope({ scope: "battle", target: battleId, event, payload });
}

export function emitToMarket(event: string, payload: unknown) {
	emitEnvelope({ scope: "market", event, payload });
}

export function emitToAll(event: string, payload: unknown) {
	emitEnvelope({ scope: "all", event, payload });
}

export function disconnectUserSockets(userId: string) {
	io?.in(`user:${userId}`).disconnectSockets(true);
}

export function disconnectSessionSockets(sessionIds: string[]) {
	for (const sessionId of sessionIds) io?.in(`session:${sessionId}`).disconnectSockets(true);
}
