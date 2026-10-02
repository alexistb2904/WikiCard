import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { jsonSafe } from "../lib/json.js";
import { RATE_LIMITS } from "../lib/rate-limit.js";
import { requireUser } from "../services/auth.service.js";
import { claimQuest, synchronizeCollectionQuests } from "../services/quest.service.js";
import { ensureQuestCatalog } from "../services/quest-catalog.service.js";

export async function questRoutes(app: FastifyInstance) {
	app.get("/quests", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		const user = await requireUser(request);
		await ensureQuestCatalog();
		await synchronizeCollectionQuests(user.id);
		const quests = await prisma.quest.findMany({
			where: { active: true },
			orderBy: [{ cadence: "asc" }, { createdAt: "asc" }],
			include: { progress: { where: { userId: user.id }, orderBy: { updatedAt: "desc" }, take: 1 } },
		});
		return jsonSafe(quests);
	});

	app.post("/quests/:progressId/claim", { config: { rateLimit: RATE_LIMITS.questClaim } }, async (request) => {
		const user = await requireUser(request);
		const { progressId } = z.object({ progressId: z.string().uuid() }).parse(request.params);
		return jsonSafe(await claimQuest(user.id, progressId));
	});
}
