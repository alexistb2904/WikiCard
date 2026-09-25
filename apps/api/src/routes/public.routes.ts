import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getPublicDemoPack } from "../services/demo-pack.service.js";

export async function publicRoutes(app: FastifyInstance) {
	app.get(
		"/public/demo-pack",
		{ config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
		async (request, reply) => {
			z.object({}).strict().parse(request.query ?? {});
			const payload = await getPublicDemoPack();
			reply.header("cache-control", "public, max-age=300, stale-while-revalidate=3300");
			reply.header("x-robots-tag", "noindex");
			return payload;
		},
	);
}
