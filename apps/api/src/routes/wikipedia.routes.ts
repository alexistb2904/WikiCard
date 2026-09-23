import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getWikipediaQueue, jobKey } from "../lib/queues.js";
import { requireAdmin, requireUser } from "../services/auth.service.js";
import { wikipediaService } from "../services/wikipedia.service.js";


export async function wikipediaRoutes(app: FastifyInstance) {
  app.get("/wikipedia/search", async (request) => {
    await requireUser(request);
    const { q } = z.object({ q: z.string().min(2).max(120) }).parse(request.query);
    return wikipediaService.search(q);
  });

  app.post("/admin/wikipedia/hydrate", async (request) => {
    const admin = await requireAdmin(request);
    const { title } = z.object({ title: z.string().min(1).max(255) }).parse(request.body);
    const job = await getWikipediaQueue().add("hydrate", { title, requestedBy: admin.id }, { jobId: jobKey("hydrate", title), removeOnComplete: 1000, removeOnFail: 5000 });
    return { queued: true, jobId: job.id };
  });

  app.post("/admin/wikipedia/catalog-sync", async (request) => {
    const admin = await requireAdmin(request);
    const job = await getWikipediaQueue().add("catalog-page", { requestedBy: admin.id }, { jobId: jobKey("catalog-start", String(Date.now())), removeOnComplete: 100, removeOnFail: 1000 });
    return { queued: true, jobId: job.id };
  });
}
