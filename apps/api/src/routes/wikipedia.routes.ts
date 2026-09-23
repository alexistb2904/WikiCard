import type { FastifyInstance } from "fastify";
import { Queue } from "bullmq";
import { z } from "zod";
import { bullConnection } from "../lib/redis.js";
import { requireAdmin, requireUser } from "../services/auth.service.js";
import { wikipediaService } from "../services/wikipedia.service.js";

const wikipediaQueue = new Queue("wikipedia", { connection: bullConnection });

export async function wikipediaRoutes(app: FastifyInstance) {
  app.get("/wikipedia/search", async (request) => {
    await requireUser(request);
    const { q } = z.object({ q: z.string().min(2).max(120) }).parse(request.query);
    return wikipediaService.search(q);
  });

  app.post("/admin/wikipedia/hydrate", async (request) => {
    const admin = await requireAdmin(request);
    const { title } = z.object({ title: z.string().min(1).max(255) }).parse(request.body);
    const job = await wikipediaQueue.add("hydrate", { title, requestedBy: admin.id }, { jobId: `hydrate:${title}`, removeOnComplete: 1000, removeOnFail: 5000 });
    return { queued: true, jobId: job.id };
  });

  app.post("/admin/wikipedia/catalog-sync", async (request) => {
    const admin = await requireAdmin(request);
    const job = await wikipediaQueue.add("catalog-page", { requestedBy: admin.id }, { jobId: `catalog:start:${Date.now()}`, removeOnComplete: 100, removeOnFail: 1000 });
    return { queued: true, jobId: job.id };
  });
}
