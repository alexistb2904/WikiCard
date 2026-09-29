import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { env } from "../lib/config.js";
import { enforceRedisRateLimit, RATE_LIMITS } from "../lib/rate-limit.js";
import { requireUser } from "../services/auth.service.js";
import {
	authorizeCollectionTransfer,
	inspectCollectionTransferRequest,
	completeCollectionImport,
	consumeLiveCollectionTransfer,
	exchangeCollectionTransferCode,
	listExternalCollectionLinks,
	startCollectionImport,
	unlinkExternalCollection,
} from "../services/collection-transfer.service.js";

export async function collectionTransferRoutes(app: FastifyInstance) {
	app.post("/collection-transfer/authorize/preview", { config: { rateLimit: RATE_LIMITS.collectionAuthorization } }, async (request, reply) => {
		reply.header("Cache-Control", "no-store");
		const user = await requireUser(request);
		return inspectCollectionTransferRequest(user.id, request.body);
	});

	app.post("/collection-transfer/authorize", { config: { rateLimit: RATE_LIMITS.collectionAuthorization } }, async (request, reply) => {
		reply.header("Cache-Control", "no-store");
		const user = await requireUser(request);
		return authorizeCollectionTransfer(user.id, request.body);
	});

	app.post("/collection-transfer/token", { config: { rateLimit: false } }, async (request, reply) => {
		reply.header("Cache-Control", "no-store");
		reply.header("Pragma", "no-cache");
		return exchangeCollectionTransferCode(request.body, request.ip);
	});

	app.get("/collection-transfer/current", { config: { rateLimit: false } }, async (request, reply) => {
		reply.header("Cache-Control", "no-store");
		reply.header("Pragma", "no-cache");
		const authorization = request.headers.authorization;
		if (!authorization?.startsWith("Bearer ")) {
			await enforceRedisRateLimit({
				scope: "collection-protocol:invalid-current",
				key: request.ip,
				max: 60,
			});
			throw Object.assign(new Error("Jeton Bearer requis"), { statusCode: 401 });
		}
		return consumeLiveCollectionTransfer(authorization.slice(7), request.ip);
	});

	app.post("/me/collection/import/start", { bodyLimit: 8 * 1024 * 1024, config: { rateLimit: RATE_LIMITS.collectionImport } }, async (request) => {
		const user = await requireUser(request);
		return startCollectionImport(user.id, request.body);
	});

	app.get("/collection-transfer/callback", async (request, reply) => {
		const query = z
			.object({
				code: z.string().min(32).max(512),
				state: z.string().min(32).max(512),
			})
			.parse(request.query);
		try {
			await completeCollectionImport(query.code, query.state);
			return reply.redirect(`${env.WEB_ORIGIN}/profile?collection_import=linked`);
		} catch (error) {
			request.log.warn({ err: error }, "collection import callback failed");
			return reply.redirect(`${env.WEB_ORIGIN}/profile?collection_import=failed`);
		}
	});

	app.get("/me/collection/import/links", async (request) => {
		const user = await requireUser(request);
		return listExternalCollectionLinks(user.id);
	});

	app.delete("/me/collection/import/links/:id", { config: { rateLimit: RATE_LIMITS.profileWrite } }, async (request) => {
		const user = await requireUser(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		return unlinkExternalCollection(user.id, id);
	});
}
