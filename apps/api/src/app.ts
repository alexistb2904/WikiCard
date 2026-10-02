import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { Server as SocketIOServer, type Socket } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { ZodError } from "zod";
import { env } from "./lib/config.js";
import { prisma } from "./lib/prisma.js";
import { queueConnection, redis } from "./lib/redis.js";
import { closeApiQueues } from "./lib/queues.js";
import { authRoutes } from "./routes/auth.routes.js";
import { wikipediaRoutes } from "./routes/wikipedia.routes.js";
import { packRoutes } from "./routes/pack.routes.js";
import { shopRoutes } from "./routes/shop.routes.js";
import { cardRoutes } from "./routes/card.routes.js";
import { marketRoutes } from "./routes/market.routes.js";
import { deckRoutes } from "./routes/deck.routes.js";
import { battleRoutes } from "./routes/battle.routes.js";
import { questRoutes } from "./routes/quest.routes.js";
import { guildRoutes } from "./routes/guild.routes.js";
import { profileRoutes } from "./routes/profile.routes.js";
import { collectionTransferRoutes } from "./routes/collection-transfer.routes.js";
import { socialRoutes } from "./routes/social.routes.js";
import { leaderboardRoutes } from "./routes/leaderboard.routes.js";
import { adminRoutes } from "./routes/admin.routes.js";
import { publicRoutes } from "./routes/public.routes.js";
import { moderationRoutes } from "./routes/moderation.routes.js";
import { validateUserGeneratedBody } from "./services/content-moderation.service.js";
import { submitBattleAction } from "./services/battle.service.js";
import { authenticateAccessToken } from "./services/auth.service.js";
import { bindRealtimeServer, dispatchRedisRealtimeMessage, REALTIME_REDIS_CHANNEL } from "./lib/realtime.js";
import { enforceRealtimeRateLimit } from "./lib/rate-limit.js";

function parseCookie(header: string | undefined): Record<string, string> {
	if (!header) return {};
	const entries: Array<[string, string]> = [];
	for (const part of header.split(";")) {
		const [rawKey, ...rawValueParts] = part.trim().split("=");
		if (!rawKey || rawValueParts.length === 0) continue;
		entries.push([rawKey, decodeURIComponent(rawValueParts.join("="))]);
	}
	return Object.fromEntries(entries);
}

function scheduleSocketExpiry(socket: Socket, expiresAt: number) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const schedule = () => {
		const remaining = expiresAt - Date.now();
		if (remaining <= 0) {
			socket.disconnect(true);
			return;
		}
		timer = setTimeout(schedule, Math.min(remaining, 24 * 60 * 60 * 1000));
	};
	schedule();
	socket.once("disconnect", () => {
		if (timer) clearTimeout(timer);
	});
}

export async function buildApp(options: { enableRealtime?: boolean } = {}) {
	const app = Fastify({
		trustProxy: true,
		genReqId: () => randomUUID(),
		logger: { level: env.NODE_ENV === "development" ? "debug" : "info", redact: ["req.headers.authorization", "req.headers.cookie", "res.headers.set-cookie"] },
		bodyLimit: 1_048_576,
	});

	if (redis.status === "wait") await redis.connect();
	if (queueConnection.status === "wait") await queueConnection.connect();
	await app.register(cookie);
	await app.register(cors, { origin: env.WEB_ORIGINS, credentials: true, methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] });
	await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } });
	if (env.NODE_ENV !== "test") {
		await app.register(rateLimit, {
			max: 1_200,
			timeWindow: "1 minute",
			redis,
			nameSpace: "wikicard:ratelimit:http:",
			enableDraftSpec: true,
			skipOnError: false,
		});
	}

	const browserOrigins = new Set(env.WEB_ORIGINS);
	app.addHook("preValidation", async (request) => {
		if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return;
		const origin = request.headers.origin;
		if (origin && !browserOrigins.has(origin)) {
			throw Object.assign(new Error("Origine de requête non autorisée"), { statusCode: 403 });
		}
		validateUserGeneratedBody(request.url, request.body);
	});

	app.get("/health", async () => ({ status: "ok", service: "wikicard-api" }));
	app.get("/ready", async (_request, reply) => {
		const checks = { database: false, redis: false };
		try {
			await prisma.$queryRaw`SELECT 1`;
			checks.database = true;
		} catch {}
		try {
			checks.redis = (await redis.ping()) === "PONG";
		} catch {}
		if (!checks.database || !checks.redis) reply.code(503);
		return { status: checks.database && checks.redis ? "ready" : "degraded", checks };
	});

	await app.register(publicRoutes);
	await app.register(authRoutes);
	await app.register(wikipediaRoutes);
	await app.register(packRoutes);
	await app.register(shopRoutes);
	await app.register(cardRoutes);
	await app.register(marketRoutes);
	await app.register(deckRoutes);
	await app.register(battleRoutes);
	await app.register(questRoutes);
	await app.register(guildRoutes);
	await app.register(profileRoutes);
	await app.register(collectionTransferRoutes);
	await app.register(socialRoutes);
	await app.register(moderationRoutes);
	await app.register(leaderboardRoutes);
	await app.register(adminRoutes);

	app.setErrorHandler((error, request, reply) => {
		if (error instanceof ZodError) return reply.code(400).send({ error: "VALIDATION_ERROR", message: "Invalid request", details: error.issues, requestId: request.id });
		const statusCode = Number((error as { statusCode?: number }).statusCode ?? 500);
		const retryAfterSeconds = Number((error as { retryAfterSeconds?: number }).retryAfterSeconds ?? 0);
		if (statusCode === 429 && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
			reply.header("Retry-After", String(Math.ceil(retryAfterSeconds)));
		}
		const errorMessage = error instanceof Error ? error.message : "Request failed";
		if (statusCode >= 500) request.log.error({ err: error }, "request failed");
		return reply
			.code(statusCode)
			.send({ error: statusCode >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR", message: statusCode >= 500 ? "Unexpected server error" : errorMessage, requestId: request.id });
	});

	const enableRealtime = options.enableRealtime ?? env.NODE_ENV !== "test";
	let io: SocketIOServer | undefined;
	let pub: ReturnType<typeof redis.duplicate> | undefined;
	let sub: ReturnType<typeof redis.duplicate> | undefined;
	let realtimeSub: ReturnType<typeof redis.duplicate> | undefined;

	if (enableRealtime) {
		io = new SocketIOServer(app.server, { cors: { origin: env.WEB_ORIGINS, credentials: true }, transports: ["websocket"], pingTimeout: 20_000 });
		bindRealtimeServer(io);
		pub = redis.duplicate();
		sub = redis.duplicate();
		await Promise.all([pub.connect(), sub.connect()]);
		io.adapter(createAdapter(pub, sub));

		realtimeSub = redis.duplicate();
		await realtimeSub.connect();
		await realtimeSub.subscribe(REALTIME_REDIS_CHANNEL);
		realtimeSub.on("message", (channel, message) => {
			if (channel === REALTIME_REDIS_CHANNEL) dispatchRedisRealtimeMessage(message);
		});

		io.use(async (socket, next) => {
			try {
				const cookies = parseCookie(socket.request.headers.cookie);
				const raw = cookies[env.SESSION_COOKIE_NAME];
				if (!raw) return next(new Error("unauthorized"));
				const authenticated = await authenticateAccessToken(raw);
				socket.data.userId = authenticated.user.id;
				socket.data.sessionId = authenticated.sessionId;
				socket.data.sessionExpiresAt = Math.min(authenticated.expiresAt, authenticated.refreshExpiresAt);
				next();
			} catch {
				next(new Error("unauthorized"));
			}
		});

		io.on("connection", (socket) => {
			const userId = String(socket.data.userId);
			let joinedBattleRooms: string[] = [];
			socket.on("disconnecting", () => { joinedBattleRooms = [...socket.rooms].filter((room) => room.startsWith("battle:")); });
			socket.on("disconnect", async () => {
				for (const room of joinedBattleRooms) {
					const remaining = await io?.in(room).fetchSockets().catch(() => []);
					if (!remaining?.some((peer) => peer.data.userId === userId)) io?.to(room).emit("battle:presence", { battleId: room.slice(7), userId, connected: false });
				}
			});
			const sessionId = String(socket.data.sessionId);
			const sessionExpiresAt = Number(socket.data.sessionExpiresAt);
			if (Number.isFinite(sessionExpiresAt)) scheduleSocketExpiry(socket, sessionExpiresAt);
			void socket.join(`user:${userId}`);
			void socket.join(`session:${sessionId}`);

			const reauthenticate = async () => {
				const raw = parseCookie(socket.request.headers.cookie)[env.SESSION_COOKIE_NAME];
				if (!raw) throw new Error("unauthorized");
				const authenticated = await authenticateAccessToken(raw);
				if (authenticated.user.id !== userId) throw new Error("unauthorized");
				return authenticated;
			};
			socket.on("battle:join", async (battleId: string, ack?: (payload: unknown) => void) => {
				try {
					await enforceRealtimeRateLimit(userId, "battle-join");
					await reauthenticate();
					const battle = await prisma.battle.findUnique({ where: { id: battleId }, select: { challengerId: true, opponentId: true } });
					if (!battle || (battle.challengerId !== userId && battle.opponentId !== userId)) return ack?.({ ok: false });
					await socket.join(`battle:${battleId}`);
					io?.to(`battle:${battleId}`).emit("battle:presence", { battleId, userId, connected: true });
					ack?.({ ok: true });
				} catch {
					ack?.({ ok: false });
				}
			});
			socket.on("battle:leave", async (battleId: string) => {
				if (typeof battleId !== "string") return;
				await socket.leave(`battle:${battleId}`);
			});
			socket.on("market:join", async () => {
				try {
					await enforceRealtimeRateLimit(userId, "market-join");
					await reauthenticate();
					await socket.join("market");
				} catch {
					socket.disconnect(true);
				}
			});
			socket.on("market:leave", async () => {
				await socket.leave("market");
			});
			socket.on("battle:action", async (payload: { battleId: string; cardInstanceId: string }, ack?: (payload: unknown) => void) => {
				try {
					await enforceRealtimeRateLimit(userId, "battle-action");
					await reauthenticate();
					const result = await submitBattleAction({ battleId: payload.battleId, userId, cardInstanceId: payload.cardInstanceId });
					io?.to(`battle:${payload.battleId}`).emit("battle:update", result);
					ack?.({ ok: true, result });
				} catch (error) {
					ack?.({ ok: false, message: error instanceof Error ? error.message : "Battle action failed" });
				}
			});
		});
	}

	app.addHook("onClose", async () => {
		bindRealtimeServer(null);
		await closeApiQueues();
		const closers: Array<Promise<unknown>> = [prisma.$disconnect(), redis.quit()];
		if (io) closers.push(io.close());
		if (pub) closers.push(pub.quit());
		if (sub) closers.push(sub.quit());
		if (realtimeSub) closers.push(realtimeSub.quit());
		if (queueConnection.status === "wait") queueConnection.disconnect();
		else if (queueConnection.status !== "end") closers.push(queueConnection.quit());
		await Promise.allSettled(closers);
	});
	return app;
}
