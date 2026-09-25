import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { emitToUser } from "../lib/realtime.js";
import { sendNotificationPush } from "./push.service.js";

type PersistedNotification = {
	id: string;
	userId: string;
	type: string;
	title: string;
	body: string;
	metadata: unknown;
	readAt: Date | null;
	createdAt: Date;
};

export function publishNotification(notification: PersistedNotification) {
	emitToUser(notification.userId, "notification:new", notification);
	const metadata =
		notification.metadata && typeof notification.metadata === "object" && !Array.isArray(notification.metadata)
			? (notification.metadata as Record<string, unknown>)
			: null;
	void sendNotificationPush({
		userId: notification.userId,
		type: notification.type,
		title: notification.title,
		body: notification.body,
		metadata,
		notificationId: notification.id,
	}).catch(() => undefined);
}

export async function createNotification(input: {
	userId: string;
	type: string;
	title: string;
	body: string;
	metadata?: Prisma.InputJsonValue;
}) {
	const notification = await prisma.notification.create({
		data: {
			userId: input.userId,
			type: input.type,
			title: input.title,
			body: input.body,
			...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
		},
	});
	publishNotification(notification);
	return notification;
}
