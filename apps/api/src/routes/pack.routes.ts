import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { jsonSafe } from "../lib/json.js";
import { RATE_LIMITS } from "../lib/rate-limit.js";
import { requireUser } from "../services/auth.service.js";
import { getPackBalance, openPack } from "../services/pack.service.js";
import { getRuntimeGameConfig } from "../services/config.service.js";

export async function packRoutes(app: FastifyInstance) {
	app.get("/packs", async (request) => {
		const user = await requireUser(request);
		const [balance, config] = await Promise.all([getPackBalance(user.id), getRuntimeGameConfig()]);
		return {
			...balance,
			serverNow: new Date(),
			packsPerMinute: 1 / balance.packEveryMinutes,
			packEveryMinutes: balance.packEveryMinutes,
			cardsPerPack: config.cardsPerPack,
			dropRates: config.dropRates,
			pityThreshold: config.pityThreshold,
			pityMinimumRarity: config.pityMinimumRarity,
		};
	});

	app.post("/packs/open", { config: { rateLimit: RATE_LIMITS.packOpen } }, async (request) => {
		const user = await requireUser(request);
		const header = request.headers["idempotency-key"];
		const key = z
			.string()
			.uuid()
			.parse(Array.isArray(header) ? header[0] : header);
		const body = z.object({ packKey: z.string().trim().min(2).max(32).default("STANDARD") }).parse(request.body ?? {});
		return jsonSafe(await openPack(user.id, key, body.packKey));
	});
}
