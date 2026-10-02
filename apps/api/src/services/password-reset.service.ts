import { prisma } from "../lib/prisma.js";
import { hashToken } from "../lib/security.js";
import { hashPassword } from "./auth.service.js";

function invalidToken() {
	return Object.assign(new Error("Lien de réinitialisation invalide ou expiré"), { statusCode: 400 });
}

export async function consumePasswordResetToken(rawToken: string, password: string): Promise<string> {
	const tokenHash = hashToken(rawToken);
	const passwordHash = await hashPassword(password);
	return prisma.$transaction(async (tx) => {
		const token = await tx.passwordResetToken.findUnique({ where: { tokenHash }, select: { id: true, userId: true } });
		if (!token) throw invalidToken();
		const now = new Date();
		const claimed = await tx.passwordResetToken.updateMany({
			where: { id: token.id, usedAt: null, expiresAt: { gt: now } },
			data: { usedAt: now },
		});
		if (claimed.count !== 1) throw invalidToken();
		await tx.user.update({ where: { id: token.userId }, data: { passwordHash, passwordEnabled: true } });
		await tx.passwordResetToken.updateMany({ where: { userId: token.userId, usedAt: null }, data: { usedAt: now } });
		await tx.session.updateMany({ where: { userId: token.userId, revokedAt: null }, data: { revokedAt: now } });
		return token.userId;
	});
}
