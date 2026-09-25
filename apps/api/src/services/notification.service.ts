import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { emitToUser } from "../lib/realtime.js";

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
	emitToUser(input.userId, "notification:new", notification);
	return notification;
}
