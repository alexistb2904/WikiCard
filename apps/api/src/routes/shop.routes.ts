import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { jsonSafe } from "../lib/json.js";
import { authenticatedRateLimitKey } from "../lib/rate-limit.js";
import { requireUser } from "../services/auth.service.js";
import { getShopState, purchaseShopItem } from "../services/shop.service.js";

export async function shopRoutes(app: FastifyInstance) {
	app.get("/shop", async (request) => {
		const user = await requireUser(request);
		return jsonSafe(await getShopState(user.id));
	});

	app.post("/shop/purchase", { config: { rateLimit: { max: 30, timeWindow: "1 minute", groupId: "shop-purchase", keyGenerator: authenticatedRateLimitKey } } }, async (request) => {
		const user = await requireUser(request);
		const header = request.headers["idempotency-key"];
		const idempotencyKey = z.string().uuid().parse(Array.isArray(header) ? header[0] : header);
		const body = z
			.object({
				sku: z.string().trim().min(2).max(64),
				quantity: z.number().int().min(1).max(100).default(1),
			})
			.parse(request.body ?? {});
		return jsonSafe(await purchaseShopItem({ userId: user.id, sku: body.sku, quantity: body.quantity, idempotencyKey }));
	});
}
