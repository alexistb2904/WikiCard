import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { Server as SocketIOServer } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { ZodError } from "zod";
import { env } from "./lib/config.js";
import { prisma } from "./lib/prisma.js";
import { hashToken } from "./lib/security.js";
import { bullConnection, redis } from "./lib/redis.js";
import { closeApiQueues } from "./lib/queues.js";
import { authRoutes } from "./routes/auth.routes.js";
import { wikipediaRoutes } from "./routes/wikipedia.routes.js";
import { packRoutes } from "./routes/pack.routes.js";
import { cardRoutes } from "./routes/card.routes.js";
import { marketRoutes } from "./routes/market.routes.js";
import { deckRoutes } from "./routes/deck.routes.js";
import { battleRoutes } from "./routes/battle.routes.js";
import { questRoutes } from "./routes/quest.routes.js";
import { guildRoutes } from "./routes/guild.routes.js";
import { profileRoutes } from "./routes/profile.routes.js";
import { socialRoutes } from "./routes/social.routes.js";
import { leaderboardRoutes } from "./routes/leaderboard.routes.js";
import { adminRoutes } from "./routes/admin.routes.js";
import { submitBattleAction } from "./services/battle.service.js";
import { bindRealtimeServer } from "./lib/realtime.js";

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

export async function buildApp(options: { enableRealtime?: boolean } = {}) {
	const app = Fastify({
		trustProxy: true,
		genReqId: () => randomUUID(),
		logger: { level: env.NODE_ENV === "development" ? "debug" : "info", redact: ["req.headers.authorization", "req.headers.cookie", "res.headers.set-cookie"] },
	});

	if (redis.status === "wait") await redis.connect();
	await app.register(cookie);
	await app.register(cors, { origin: env.WEB_ORIGIN, credentials: true, methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] });
	await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } });
	if (env.NODE_ENV !== "test")
		await app.register(rateLimit, {
			max: 240,
			timeWindow: "1 minute",
			redis,
			keyGenerator: (request) => {
				const sessionToken = request.cookies?.[env.SESSION_COOKIE_NAME];
				return sessionToken ? `session:${hashToken(sessionToken)}` : `ip:${request.ip}`;
			},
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

	await app.register(authRoutes);
	await app.register(wikipediaRoutes);
	await app.register(packRoutes);
	await app.register(cardRoutes);
	await app.register(marketRoutes);
	await app.register(deckRoutes);
	await app.register(battleRoutes);
	await app.register(questRoutes);
	await app.register(guildRoutes);
	await app.register(profileRoutes);
	await app.register(socialRoutes);
	await app.register(leaderboardRoutes);
	await app.register(adminRoutes);

	app.setErrorHandler((error, request, reply) => {
		if (error instanceof ZodError) return reply.code(400).send({ error: "VALIDATION_ERROR", message: "Invalid request", details: error.issues, requestId: request.id });
		const statusCode = Number((error as { statusCode?: number }).statusCode ?? 500);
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

	if (enableRealtime) {
		io = new SocketIOServer(app.server, { cors: { origin: env.WEB_ORIGIN, credentials: true }, transports: ["websocket", "polling"], pingTimeout: 20_000 });
		bindRealtimeServer(io);
		pub = redis.duplicate();
		sub = redis.duplicate();
		await Promise.all([pub.connect(), sub.connect()]);
		io.adapter(createAdapter(pub, sub));

		io.use(async (socket, next) => {
			try {
				const cookies = parseCookie(socket.request.headers.cookie);
				const raw = cookies[env.SESSION_COOKIE_NAME];
				if (!raw) return next(new Error("unauthorized"));
				const session = await prisma.session.findUnique({
					where: { accessTokenHash: hashToken(raw) },
					select: { userId: true, revokedAt: true, expiresAt: true, user: { select: { status: true } } },
				});
				if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== "ACTIVE") return next(new Error("unauthorized"));
				socket.data.userId = session.userId;
				next();
			} catch (error) {
				next(error as Error);
			}
		});

		io.on("connection", (socket) => {
			const userId = String(socket.data.userId);
			void socket.join(`user:${userId}`);
			socket.on("battle:join", async (battleId: string, ack?: (payload: unknown) => void) => {
				const battle = await prisma.battle.findUnique({ where: { id: battleId }, select: { challengerId: true, opponentId: true } }).catch(() => null);
				if (!battle || (battle.challengerId !== userId && battle.opponentId !== userId)) return ack?.({ ok: false });
				await socket.join(`battle:${battleId}`);
				ack?.({ ok: true });
			});
			socket.on("battle:leave", async (battleId: string) => {
				if (typeof battleId !== "string" || !battleId) return;
				await socket.leave(`battle:${battleId}`);
			});
			socket.on("battle:action", async (payload: { battleId: string; cardInstanceId: string }, ack?: (payload: unknown) => void) => {
				try {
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
		if (bullConnection.status === "wait") bullConnection.disconnect();
		else if (bullConnection.status !== "end") closers.push(bullConnection.quit());
		await Promise.allSettled(closers);
	});
	return app;
}
