import webpush from "web-push";
import { prisma } from "../lib/prisma.js";
import { env } from "../lib/config.js";

export interface PushPayload {
	title: string;
	body: string;
	type?: string;
	url?: string;
	tag?: string;
}

let vapidKeysPromise: Promise<{ publicKey: string; privateKey: string }> | null = null;

async function loadVapidKeys() {
	const generated = webpush.generateVAPIDKeys();
	const keys = await prisma.pushVapidKey.upsert({
		where: { id: 1 },
		update: {},
		create: { id: 1, publicKey: generated.publicKey, privateKey: generated.privateKey },
		select: { publicKey: true, privateKey: true },
	});
	const subject = env.WEB_ORIGIN.startsWith("https://") ? env.WEB_ORIGIN : "mailto:noreply@wikicard.local";
	webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
	return keys;
}

async function ensureVapidKeys() {
	vapidKeysPromise ??= loadVapidKeys();
	try {
		return await vapidKeysPromise;
	} catch (cause) {
		vapidKeysPromise = null;
		throw cause;
	}
}

export async function getPushPublicKey() {
	return (await ensureVapidKeys()).publicKey;
}

export function notificationTarget(type: string, metadata?: Record<string, unknown> | null) {
	if (type.startsWith("BATTLE_")) {
		const battleId = typeof metadata?.battleId === "string" ? metadata.battleId : "";
		return battleId ? `/battle/${battleId}` : "/battle";
	}
	if (type.startsWith("QUEST_")) return "/quests";
	if (type.startsWith("AUCTION_") || type.startsWith("MARKET_") || type === "CARD_SOLD") return "/market";
	if (type.startsWith("GUILD_")) return "/guilds";
	if (type.startsWith("FRIEND_") || type.startsWith("TRADE_")) return "/friends";
	return "/play";
}

export async function sendPushNotification(userId: string, payload: PushPayload) {
	const subscriptions = await prisma.pushSubscription.findMany({ where: { userId } });
	if (!subscriptions.length) return { sent: 0 };

	await ensureVapidKeys();
	let sent = 0;
	await Promise.allSettled(
		subscriptions.map(async (subscription) => {
			try {
				await webpush.sendNotification(
					{
						endpoint: subscription.endpoint,
						keys: { p256dh: subscription.p256dh, auth: subscription.auth },
					},
					JSON.stringify(payload),
					{ TTL: 60 * 60 * 6, urgency: "normal" },
				);
				sent += 1;
			} catch (cause) {
				const statusCode = Number((cause as { statusCode?: number }).statusCode ?? 0);
				if (statusCode === 404 || statusCode === 410) {
					await prisma.pushSubscription.deleteMany({ where: { id: subscription.id } });
					return;
				}
				throw cause;
			}
		}),
	);
	return { sent };
}

export async function sendNotificationPush(input: {
	userId: string;
	type: string;
	title: string;
	body: string;
	metadata?: Record<string, unknown> | null;
	notificationId?: string;
}) {
	return sendPushNotification(input.userId, {
		title: input.title,
		body: input.body,
		type: input.type,
		url: notificationTarget(input.type, input.metadata),
		tag: input.notificationId ? `wikicard-${input.notificationId}` : `wikicard-${input.type.toLowerCase()}`,
	});
}
