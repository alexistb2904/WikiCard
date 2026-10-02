import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getWikipediaQueue, jobKey } from "../lib/queues.js";
import { jsonSafe } from "../lib/json.js";
import { prisma } from "../lib/prisma.js";
import { RATE_LIMITS, enforceAdminMutationRateLimit } from "../lib/rate-limit.js";
import { requireAdmin, requireUser } from "../services/auth.service.js";
import { wikipediaService } from "../services/wikipedia.service.js";
import { claimWikipediaScan, cancelWikipediaScan, finishWikipediaScan, getActiveWikipediaScan, getWikipediaScan, listWikipediaScans } from "../services/wikipedia-scan.service.js";
import { areWikipediaWorkersPaused, setWikipediaWorkersPaused } from "../services/wikipedia-worker-control.service.js";

const wikipediaJobOptions = {
	attempts: 6,
	backoff: { type: "exponential" as const, delay: 5_000 },
	removeOnComplete: 1000,
	removeOnFail: 5000,
};

export async function wikipediaRoutes(app: FastifyInstance) {
	app.addHook("preHandler", enforceAdminMutationRateLimit);
	app.get("/wikipedia/search", { config: { rateLimit: RATE_LIMITS.heavyRead } }, async (request) => {
		await requireUser(request);
		const { q } = z.object({ q: z.string().min(2).max(120) }).parse(request.query);
		return wikipediaService.search(q);
	});

	app.get("/admin/wikipedia/status", async (request) => {
		await requireAdmin(request);
		const queue = getWikipediaQueue();
		const [counts, activeJobs, waitingJobs, delayedJobs, failedJobs, scans, activeScan, articleCount, hydratedCount, imageCount, activeCards, lastHydrated, lastCatalogued, queuePaused, controlPaused] =
			await Promise.all([
				queue.getJobCounts(),
				queue.getActive(0, 25),
				queue.getWaiting(0, 60),
				queue.getDelayed(0, 60),
				queue.getFailed(0, 40),
				listWikipediaScans(12),
				getActiveWikipediaScan(),
				prisma.wikipediaArticle.count(),
				prisma.wikipediaArticle.count({ where: { hydratedAt: { not: null } } }),
				prisma.wikipediaArticle.count({ where: { imageUrl: { not: null } } }),
				prisma.cardDefinition.count({ where: { active: true } }),
				prisma.wikipediaArticle.findFirst({ where: { hydratedAt: { not: null } }, orderBy: { hydratedAt: "desc" }, select: { title: true, hydratedAt: true } }),
				prisma.wikipediaArticle.findFirst({ orderBy: { cataloguedAt: "desc" }, select: { title: true, cataloguedAt: true } }),
				queue.isPaused(),
				areWikipediaWorkersPaused(),
			]);

		const summarize = (job: any, state: string) => ({
			id: job.id,
			name: job.name,
			state,
			title: typeof job.data?.title === "string" ? job.data.title : null,
			scanId: typeof job.data?.scanId === "string" ? job.data.scanId : null,
			pageNumber: Number(job.data?.pageNumber ?? 0) || null,
			progress: job.progress ?? null,
			attemptsMade: job.attemptsMade,
			attempts: Number(job.opts?.attempts ?? 1),
			failedReason: job.failedReason ?? null,
			timestamp: job.timestamp,
			processedOn: job.processedOn ?? null,
			finishedOn: job.finishedOn ?? null,
		});

		const currentJobs = [
			...activeJobs.map((job) => summarize(job, "active")),
			...waitingJobs.map((job) => summarize(job, "waiting")),
			...delayedJobs.map((job) => summarize(job, "delayed")),
		];
		return jsonSafe({
			counts,
			workers: {
				paused: queuePaused || controlPaused,
				active: activeJobs.length,
				waiting: counts.waiting ?? 0,
				delayed: counts.delayed ?? 0,
			},
			scan: activeScan,
			scans,
			currentJobs,
			failed: failedJobs.map((job) => summarize(job, "failed")),
			hydrates: {
				active: currentJobs.filter((job) => job.name === "hydrate" && job.state === "active"),
				waiting: currentJobs.filter((job) => job.name === "hydrate" && job.state === "waiting").slice(0, 20),
				delayed: currentJobs.filter((job) => job.name === "hydrate" && job.state === "delayed").slice(0, 20),
				failed: failedJobs
					.filter((job) => job.name === "hydrate")
					.slice(0, 20)
					.map((job) => summarize(job, "failed")),
			},
			catalog: {
				articleCount,
				hydratedCount,
				imageCount,
				activeCards,
				lastHydrated,
				lastCatalogued,
			},
		});
	});

	app.post("/admin/wikipedia/workers/pause", async (request) => {
		const admin = await requireAdmin(request);
		const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const queue = getWikipediaQueue();
		const [before, activeScan] = await Promise.all([queue.getJobCounts(), getActiveWikipediaScan()]);
		await setWikipediaWorkersPaused(true);
		await queue.pause();
		if (activeScan) await cancelWikipediaScan(activeScan.scanId);
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "WIKIPEDIA_WORKERS_PAUSE",
				targetType: "WikipediaWorker",
				reason,
				before,
				after: { paused: true, cancelledScanId: activeScan?.scanId ?? null },
			},
		});
		return { paused: true, cancelledScanId: activeScan?.scanId ?? null, activeBeforePause: before.active ?? 0 };
	});

	app.post("/admin/wikipedia/workers/resume", async (request) => {
		const admin = await requireAdmin(request);
		const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const queue = getWikipediaQueue();
		await setWikipediaWorkersPaused(false);
		await queue.resume();
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "WIKIPEDIA_WORKERS_RESUME",
				targetType: "WikipediaWorker",
				reason,
				after: { paused: false },
			},
		});
		return { paused: false };
	});

	app.post("/admin/wikipedia/hydrate", async (request) => {
		const admin = await requireAdmin(request);
		if (await areWikipediaWorkersPaused()) throw Object.assign(new Error("Les workers Wikipédia sont en pause"), { statusCode: 409 });
		const { title } = z.object({ title: z.string().min(1).max(255) }).parse(request.body);
		const job = await getWikipediaQueue().add(
			"hydrate",
			{ title, requestedBy: admin.id },
			{
				...wikipediaJobOptions,
				jobId: jobKey("hydrate", title),
			}
		);
		return { queued: true, jobId: job.id };
	});

	app.post("/admin/wikipedia/catalog-sync", async (request) => {
		const admin = await requireAdmin(request);
		if (await areWikipediaWorkersPaused()) throw Object.assign(new Error("Les workers Wikipédia sont en pause"), { statusCode: 409 });
		const queue = getWikipediaQueue();
		let scanId = randomUUID();
		let claim = await claimWikipediaScan({ scanId, requestedBy: admin.id });

		if (!claim.claimed) {
			const existing = claim.scan;
			if (existing) {
				const live = [...(await queue.getActive(0, 100)), ...(await queue.getWaiting(0, 300)), ...(await queue.getDelayed(0, 300))].some(
					(job) => job.name === "catalog-page" && job.data?.scanId === existing.scanId
				);
				if (live || Date.now() - existing.updatedAt < 15 * 60_000) {
					return { queued: false, alreadyRunning: true, scanId: existing.scanId, scan: existing };
				}
				await finishWikipediaScan(existing.scanId, "failed", { lastError: "Scan interrompu sans tâche BullMQ active." });
			}
			scanId = randomUUID();
			claim = await claimWikipediaScan({ scanId, requestedBy: admin.id });
			if (!claim.claimed) return { queued: false, alreadyRunning: true, scanId: claim.scan?.scanId ?? null, scan: claim.scan };
		}

		try {
			const job = await queue.add(
				"catalog-page",
				{
					scanId,
					requestedBy: admin.id,
					pageNumber: 1,
					startedAt: claim.scan.startedAt,
					stats: { scanned: 0, imported: 0, rejected: 0, rejectionReasons: {} },
				},
				{
					jobId: jobKey("catalog-start", scanId),
					attempts: 8,
					backoff: { type: "exponential", delay: 5_000 },
					removeOnComplete: 500,
					removeOnFail: 5000,
				}
			);
			return { queued: true, scanId, jobId: job.id, scan: claim.scan };
		} catch (error) {
			await finishWikipediaScan(scanId, "failed", { lastError: error instanceof Error ? error.message : String(error) });
			throw error;
		}
	});

	app.post("/admin/wikipedia/catalog-sync/:scanId/stop", async (request) => {
		await requireAdmin(request);
		const { scanId } = z.object({ scanId: z.uuid() }).parse(request.params);
		const scan = await getWikipediaScan(scanId);
		if (!scan) throw Object.assign(new Error("Scan introuvable"), { statusCode: 404 });
		if (scan.status === "cancelled") return { stopped: true, scan };
		const active = await getActiveWikipediaScan();
		if (active?.scanId !== scanId) throw Object.assign(new Error("Ce scan n'est plus actif"), { statusCode: 409 });
		const stopped = await cancelWikipediaScan(scanId);
		const queue = getWikipediaQueue();
		const queued = await queue.getJobs(["waiting", "delayed"], 0, 500);
		await Promise.allSettled(queued.filter((job) => job.name === "catalog-page" && job.data?.scanId === scanId).map((job) => job.remove()));
		return { stopped: true, scan: stopped };
	});
}
