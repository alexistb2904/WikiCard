import type { FastifyInstance } from "fastify";
import type { Prisma } from "../../generated/prisma/client.js";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticatedRateLimitKey, enforceAdminMutationRateLimit } from "../lib/rate-limit.js";
import { jsonSafe } from "../lib/json.js";
import { requireAdmin, requireUser } from "../services/auth.service.js";
import { publishNotification } from "../services/notification.service.js";

const targetTypeSchema = z.enum(["CARD", "PROFILE", "MESSAGE"]);
const reasonSchema = z.enum(["SPAM", "OFFENSIVE", "HATE", "HARASSMENT", "IMPERSONATION", "SEXUAL", "SCAM", "MISLEADING", "COPYRIGHT", "OTHER"]);
const statusSchema = z.enum(["OPEN", "IN_REVIEW", "RESOLVED", "DISMISSED"]);

function autoPriority(targetType: z.infer<typeof targetTypeSchema>, reason: z.infer<typeof reasonSchema>): number {
	if (reason === "HATE" || reason === "SCAM" || reason === "IMPERSONATION") return 2;
	if (targetType === "MESSAGE" && (reason === "HARASSMENT" || reason === "SEXUAL")) return 2;
	if (reason === "HARASSMENT" || reason === "SEXUAL") return 1;
	return 0;
}

async function buildSnapshot(reporterId: string, targetType: z.infer<typeof targetTypeSchema>, targetId: string): Promise<{ snapshot: Prisma.InputJsonValue; targetOwnerId: string | null; targetLabel: string }> {
	if (targetType === "PROFILE") {
		const user = await prisma.user.findFirst({
			where: { id: targetId, status: { not: "DELETED" } },
			select: {
				id: true,
				username: true,
				avatarUrl: true,
				role: true,
				status: true,
				level: true,
				createdAt: true,
				showcaseSlots: {
					orderBy: { slot: "asc" },
					select: { slot: true, cardInstance: { select: { id: true, definition: { select: { id: true, article: { select: { title: true } } } } } } },
				},
			},
		});
		if (!user) throw Object.assign(new Error("Profil introuvable."), { statusCode: 404 });
		if (user.id === reporterId) throw Object.assign(new Error("Vous ne pouvez pas signaler votre propre profil."), { statusCode: 400 });
		return {
			targetOwnerId: user.id,
			targetLabel: `@${user.username}`,
			snapshot: {
				kind: "PROFILE",
				user: {
					id: user.id,
					username: user.username,
					avatarUrl: user.avatarUrl,
					role: user.role,
					status: user.status,
					level: user.level,
					createdAt: user.createdAt.toISOString(),
					showcase: user.showcaseSlots.map((slot) => ({
						slot: slot.slot,
						cardInstanceId: slot.cardInstance.id,
						cardDefinitionId: slot.cardInstance.definition.id,
						title: slot.cardInstance.definition.article.title,
					})),
				},
			},
		};
	}

	if (targetType === "CARD") {
		const card = await prisma.cardDefinition.findUnique({
			where: { id: targetId },
			select: {
				id: true,
				rarity: true,
				attack: true,
				defense: true,
				power: true,
				active: true,
				imageOverrideUrl: true,
				article: { select: { id: true, title: true, description: true, imageUrl: true, url: true } },
			},
		});
		if (!card) throw Object.assign(new Error("Carte introuvable."), { statusCode: 404 });
		return {
			targetOwnerId: null,
			targetLabel: card.article.title,
			snapshot: {
				kind: "CARD",
				card: {
					id: card.id,
					rarity: card.rarity,
					attack: card.attack,
					defense: card.defense,
					power: card.power,
					active: card.active,
					imageUrl: card.imageOverrideUrl ?? card.article.imageUrl,
					articleId: card.article.id,
					title: card.article.title,
					description: card.article.description,
					url: card.article.url,
				},
			},
		};
	}

	const message = await prisma.friendMessage.findUnique({
		where: { id: targetId },
		select: {
			id: true,
			senderId: true,
			recipientId: true,
			body: true,
			createdAt: true,
			sender: { select: { username: true } },
			recipient: { select: { username: true } },
		},
	});
	if (!message) throw Object.assign(new Error("Message introuvable ou déjà expiré."), { statusCode: 404 });
	if (message.senderId !== reporterId && message.recipientId !== reporterId) {
		throw Object.assign(new Error("Vous ne pouvez signaler que les messages de vos conversations."), { statusCode: 403 });
	}

	const from = new Date(message.createdAt.getTime() - 24 * 60 * 60 * 1000);
	const context = await prisma.friendMessage.findMany({
		where: {
			createdAt: { gte: from, lte: message.createdAt },
			OR: [
				{ senderId: message.senderId, recipientId: message.recipientId },
				{ senderId: message.recipientId, recipientId: message.senderId },
			],
		},
		orderBy: { createdAt: "asc" },
		take: 250,
		select: {
			id: true,
			senderId: true,
			recipientId: true,
			body: true,
			createdAt: true,
			sender: { select: { username: true } },
			recipient: { select: { username: true } },
		},
	});

	return {
		targetOwnerId: message.senderId,
		targetLabel: `@${message.sender.username} → @${message.recipient.username}`,
		snapshot: {
			kind: "MESSAGE",
			message: {
				id: message.id,
				senderId: message.senderId,
				senderUsername: message.sender.username,
				recipientId: message.recipientId,
				recipientUsername: message.recipient.username,
				body: message.body,
				createdAt: message.createdAt.toISOString(),
			},
			contextHours: 24,
			context: context.map((entry) => ({
				id: entry.id,
				senderId: entry.senderId,
				senderUsername: entry.sender.username,
				recipientId: entry.recipientId,
				recipientUsername: entry.recipient.username,
				body: entry.body,
				createdAt: entry.createdAt.toISOString(),
			})),
		},
	};
}

export async function moderationRoutes(app: FastifyInstance) {
	app.addHook("preHandler", enforceAdminMutationRateLimit);
	app.post("/reports", { config: { rateLimit: { max: 12, timeWindow: "10 minutes", groupId: "moderation-report", keyGenerator: authenticatedRateLimitKey } } }, async (request, reply) => {
		const reporter = await requireUser(request);
		const input = z.object({
			targetType: targetTypeSchema,
			targetId: z.string().uuid(),
			reason: reasonSchema,
			details: z.string().trim().max(1200).optional(),
		}).parse(request.body);

		const duplicate = await prisma.moderationReport.findFirst({
			where: {
				reporterId: reporter.id,
				targetType: input.targetType,
				targetId: input.targetId,
				status: { in: ["OPEN", "IN_REVIEW"] },
			},
			select: { id: true, status: true, createdAt: true },
		});
		if (duplicate) return reply.code(200).send({ ok: true, report: duplicate, duplicate: true });

		const openCount = await prisma.moderationReport.count({
			where: { reporterId: reporter.id, status: { in: ["OPEN", "IN_REVIEW"] } },
		});
		if (openCount >= 20) throw Object.assign(new Error("Trop de signalements sont déjà en cours de traitement."), { statusCode: 429 });

		const { snapshot, targetOwnerId, targetLabel } = await buildSnapshot(reporter.id, input.targetType, input.targetId);
		const report = await prisma.moderationReport.create({
			data: {
				reporterId: reporter.id,
				targetType: input.targetType,
				targetId: input.targetId,
				targetLabel,
				targetOwnerId,
				reason: input.reason,
				details: input.details || null,
				snapshot,
				priority: autoPriority(input.targetType, input.reason),
			},
			select: { id: true, status: true, createdAt: true },
		});
		return reply.code(201).send({ ok: true, report });
	});

	app.get("/admin/reports", async (request) => {
		const admin = await requireAdmin(request);
		const query = z.object({
			status: statusSchema.optional(),
			targetType: targetTypeSchema.optional(),
			reason: reasonSchema.optional(),
			assignment: z.enum(["all", "mine", "unassigned"]).default("all"),
			q: z.string().trim().max(120).optional(),
			page: z.coerce.number().int().min(1).default(1),
			limit: z.coerce.number().int().min(1).max(100).default(50),
		}).parse(request.query);

		const where: Prisma.ModerationReportWhereInput = {
			...(query.status ? { status: query.status } : {}),
			...(query.targetType ? { targetType: query.targetType } : {}),
			...(query.reason ? { reason: query.reason } : {}),
			...(query.assignment === "mine" ? { assignedAdminId: admin.id } : query.assignment === "unassigned" ? { assignedAdminId: null } : {}),
			...(query.q ? {
				OR: [
					{ targetId: { contains: query.q, mode: "insensitive" } },
					{ targetLabel: { contains: query.q, mode: "insensitive" } },
					{ reporter: { is: { username: { contains: query.q, mode: "insensitive" } } } },
					{ targetOwner: { is: { username: { contains: query.q, mode: "insensitive" } } } },
				],
			} : {}),
		};

		const [items, total, byStatus, byType] = await Promise.all([
			prisma.moderationReport.findMany({
				where,
				skip: (query.page - 1) * query.limit,
				take: query.limit,
				orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
				select: {
					id: true,
					targetType: true,
					targetId: true,
					targetLabel: true,
					targetOwnerId: true,
					reason: true,
					details: true,
					status: true,
					priority: true,
					assignedAdminId: true,
					createdAt: true,
					updatedAt: true,
					reporter: { select: { id: true, username: true } },
					targetOwner: { select: { id: true, username: true, status: true } },
					assignedAdmin: { select: { id: true, username: true } },
				},
			}),
			prisma.moderationReport.count({ where }),
			prisma.moderationReport.groupBy({ by: ["status"], _count: { _all: true } }),
			prisma.moderationReport.groupBy({ by: ["targetType"], where: { status: { in: ["OPEN", "IN_REVIEW"] } }, _count: { _all: true } }),
		]);
		return jsonSafe({ items, total, page: query.page, limit: query.limit, stats: { byStatus, byType } });
	});

	app.get("/admin/reports/:id", async (request) => {
		await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		return jsonSafe(await prisma.moderationReport.findUniqueOrThrow({
			where: { id },
			include: {
				reporter: { select: { id: true, username: true, email: true } },
				targetOwner: { select: { id: true, username: true, status: true, role: true } },
				assignedAdmin: { select: { id: true, username: true } },
			},
		}));
	});

	app.patch("/admin/reports/:id", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const input = z.object({
			status: statusSchema.optional(),
			priority: z.number().int().min(0).max(3).optional(),
			assignedAdminId: z.string().uuid().nullable().optional(),
			resolution: z.string().trim().max(1000).nullable().optional(),
		}).refine((value) => Object.values(value).some((entry) => entry !== undefined), { message: "Aucune modification demandée" }).parse(request.body);

		if (input.assignedAdminId) {
			const assignee = await prisma.user.findFirst({ where: { id: input.assignedAdminId, role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
			if (!assignee) throw Object.assign(new Error("Administrateur assigné introuvable."), { statusCode: 400 });
		}
		const closing = input.status === "RESOLVED" || input.status === "DISMISSED";
		const reopening = input.status === "OPEN" || input.status === "IN_REVIEW";
		const result = await prisma.$transaction(async (tx) => {
			const before = await tx.moderationReport.findUniqueOrThrow({
				where: { id },
				select: {
					reporterId: true,
					targetType: true,
					targetLabel: true,
					status: true,
					priority: true,
					assignedAdminId: true,
					resolution: true,
					resolvedAt: true,
				},
			});
			const closingTransition = closing && before.status !== "RESOLVED" && before.status !== "DISMISSED";
			const after = await tx.moderationReport.update({
				where: { id },
				data: {
					...(input.status !== undefined ? { status: input.status } : {}),
					...(input.priority !== undefined ? { priority: input.priority } : {}),
					...(input.assignedAdminId !== undefined ? { assignedAdminId: input.assignedAdminId } : {}),
					...(input.resolution !== undefined ? { resolution: input.resolution } : {}),
					...(closing ? { resolvedAt: new Date() } : reopening ? { resolvedAt: null } : {}),
				},
				select: { status: true, priority: true, assignedAdminId: true, resolution: true, resolvedAt: true },
			});
			await tx.auditLog.create({
				data: {
					actorUserId: admin.id,
					action: "MODERATION_REPORT_UPDATE",
					targetType: "ModerationReport",
					targetId: id,
					reason: input.resolution ?? "Mise à jour du signalement",
					before: {
						status: before.status,
						priority: before.priority,
						assignedAdminId: before.assignedAdminId,
						resolution: before.resolution,
						resolvedAt: before.resolvedAt?.toISOString() ?? null,
					},
					after: { ...after, resolvedAt: after.resolvedAt?.toISOString() ?? null },
					requestId: request.id,
				},
			});

			const isDismissed = input.status === "DISMISSED";
			const closedStatus = isDismissed ? "DISMISSED" : "RESOLVED";
			const response =
				after.resolution?.trim() ||
				(isDismissed
					? "Votre signalement a été examiné et classé sans suite."
					: "Votre signalement a été examiné et traité.");
			const notification = closingTransition
				? await tx.notification.create({
						data: {
							userId: before.reporterId,
							type: isDismissed ? "MODERATION_REPORT_DISMISSED" : "MODERATION_REPORT_RESOLVED",
							title: isDismissed ? "Signalement classé sans suite" : "Signalement traité",
							body: after.resolution?.trim() ? `Réponse de la modération : ${response}` : response,
							metadata: {
								reportId: id,
								status: closedStatus,
								targetType: before.targetType,
								targetLabel: before.targetLabel,
							},
						},
					})
				: null;

			return { after, notification };
		});

		if (result.notification) publishNotification(result.notification);
		return result.after;
	});

	app.post("/admin/reports/:id/claim", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const current = await prisma.moderationReport.findUniqueOrThrow({ where: { id }, select: { assignedAdminId: true, status: true } });
		if (current.assignedAdminId && current.assignedAdminId !== admin.id) {
			throw Object.assign(new Error("Ce signalement est déjà pris en charge par un autre administrateur."), { statusCode: 409 });
		}
		if (current.status === "RESOLVED" || current.status === "DISMISSED") {
			throw Object.assign(new Error("Ce signalement est déjà clôturé."), { statusCode: 409 });
		}
		const report = await prisma.moderationReport.update({
			where: { id },
			data: { assignedAdminId: admin.id, status: "IN_REVIEW" },
			select: { id: true, assignedAdminId: true, status: true },
		});
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "MODERATION_REPORT_CLAIM",
				targetType: "ModerationReport",
				targetId: id,
				reason: "Prise en charge du signalement",
				after: report,
				requestId: request.id,
			},
		});
		return report;
	});

	app.post("/admin/users/:id/reset-showcase", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const user = await prisma.user.findUniqueOrThrow({ where: { id }, select: { username: true, status: true } });
		if (user.status === "DELETED") throw Object.assign(new Error("Compte supprimé."), { statusCode: 409 });
		const before = await prisma.profileShowcaseSlot.findMany({
			where: { userId: id },
			select: { id: true, slot: true, cardInstanceId: true },
			orderBy: { slot: "asc" },
		});
		const deleted = await prisma.profileShowcaseSlot.deleteMany({ where: { userId: id } });
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "PROFILE_SHOWCASE_RESET",
				targetType: "User",
				targetId: id,
				reason,
				before,
				after: { deleted: deleted.count },
				requestId: request.id,
			},
		});
		return { ok: true, deleted: deleted.count };
	});

	app.delete("/admin/messages/:id", async (request) => {
		const admin = await requireAdmin(request);
		const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
		const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
		const message = await prisma.friendMessage.findUnique({
			where: { id },
			select: { id: true, senderId: true, recipientId: true, body: true, createdAt: true },
		});
		if (!message) return { ok: true, alreadyDeleted: true };
		await prisma.friendMessage.delete({ where: { id } });
		await prisma.auditLog.create({
			data: {
				actorUserId: admin.id,
				action: "FRIEND_MESSAGE_DELETE",
				targetType: "FriendMessage",
				targetId: id,
				reason,
				before: { ...message, createdAt: message.createdAt.toISOString() },
				requestId: request.id,
			},
		});
		return { ok: true };
	});
}
