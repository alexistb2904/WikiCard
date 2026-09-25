import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";
import { secureToken } from "../lib/security.js";

const REGISTRATION_LIMIT = 5;
const LOCK_TTL_MS = 10_000;

function unavailable() {
	return Object.assign(new Error("Inscription temporairement indisponible. Réessayez ultérieurement."), { statusCode: 429 });
}

export async function withRegistrationCapacity<T>(registrationIpHash: string, work: () => Promise<T>): Promise<T> {
	const lockKey = `wikicard:registration-origin-lock:${registrationIpHash}`;
	const lockToken = secureToken(16);
	const acquired = await redis.set(lockKey, lockToken, "PX", LOCK_TTL_MS, "NX");
	if (acquired !== "OK") throw unavailable();

	try {
		const existing = await prisma.user.count({ where: { registrationIpHash, status: { not: "DELETED" } } });
		if (existing >= REGISTRATION_LIMIT) throw unavailable();
		return await work();
	} finally {
		await redis
			.eval(
				'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end',
				1,
				lockKey,
				lockToken,
			)
			.catch(() => undefined);
	}
}
