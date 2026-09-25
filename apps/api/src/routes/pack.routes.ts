import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { jsonSafe } from "../lib/json.js";
import { requireUser } from "../services/auth.service.js";
import { getPackBalance, openPack } from "../services/pack.service.js";
import { getRuntimeGameConfig } from "../services/config.service.js";

export async function packRoutes(app: FastifyInstance) {
	app.get("/packs", async (request) => {
		const user = await requireUser(request);
		const config = await getRuntimeGameConfig();
		const balance = await getPackBalance(user.id, config);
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

	app.post("/packs/open", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request) => {
		const user = await requireUser(request);
		const header = request.headers["idempotency-key"];
		const key = z
			.string()
			.uuid()
			.parse(Array.isArray(header) ? header[0] : header);
		return jsonSafe(await openPack(user.id, key));
	});
}
