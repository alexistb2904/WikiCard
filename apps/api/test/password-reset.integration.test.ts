import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { prisma } from "../src/lib/prisma.js";
import { buildApp } from "../src/app.js";
import { hashToken } from "../src/lib/security.js";
import { sendPasswordResetEmail } from "../src/services/password-reset-mail.service.js";
import { consumePasswordResetToken } from "../src/services/password-reset.service.js";
import { verifyPassword } from "../src/services/auth.service.js";

test("request endpoint gives the same answer for existing and unknown addresses", async () => {
	const id = randomUUID();
	const email = `reset-${id}@example.com`;
	await prisma.user.create({ data: { id, email, username: `reset_${id.slice(0, 8)}`, passwordHash: "old" } });
	const app = await buildApp({ enableRealtime: false });
	try {
		const known = await app.inject({ method: "POST", url: "/auth/request-password-reset", payload: { email } });
		const unknown = await app.inject({ method: "POST", url: "/auth/request-password-reset", payload: { email: `unknown-${id}@example.com` } });
		assert.equal(known.statusCode, 200);
		assert.equal(unknown.statusCode, 200);
		assert.deepEqual(known.json(), unknown.json());
		assert.equal(await prisma.passwordResetToken.count({ where: { userId: id } }), 0);
	} finally {
		await app.close();
		await prisma.user.delete({ where: { id } });
	}
});

test("reset mail uses the Resend template with the configured origin and exact variables", async () => {
	let sent: unknown;
	await sendPasswordResetEmail(
		{ email: "player@example.com", username: "Joueur", token: "secret-token" },
		async (payload) => { sent = payload; return { data: { id: "mail-id" }, error: null }; },
		{ apiKey: "test-key", templateId: "reset-template", webOrigin: "https://cards.alexistb.com/" },
	);
	assert.deepEqual(sent, {
		from: "WikiCard <wikicard@alexistb.com>",
		to: "player@example.com",
		template: { id: "reset-template", variables: { USERNAME: "Joueur", RESET_URL: "https://cards.alexistb.com/reset-password?token=secret-token" } },
	});
});

test("reset token is consumed once and revokes every active session", async () => {
	const id = randomUUID();
	const raw = `reset-${randomUUID()}`;
	await prisma.user.create({ data: { id, email: `reset-${id}@example.com`, username: `reset_${id.slice(0, 8)}`, passwordHash: "old" } });
	try {
		await prisma.passwordResetToken.create({ data: { userId: id, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + 60_000) } });
		await prisma.session.create({ data: { userId: id, accessTokenHash: `access-${id}`, refreshTokenHash: `refresh-${id}`, expiresAt: new Date(Date.now() + 60_000), refreshExpiresAt: new Date(Date.now() + 60_000) } });
		const results = await Promise.allSettled([consumePasswordResetToken(raw, "new-password-123"), consumePasswordResetToken(raw, "other-password-123")]);
		assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
		const user = await prisma.user.findUniqueOrThrow({ where: { id } });
		assert.equal(await verifyPassword(user.passwordHash, "new-password-123") || await verifyPassword(user.passwordHash, "other-password-123"), true);
		assert.equal(await prisma.session.count({ where: { userId: id, revokedAt: null } }), 0);
		await assert.rejects(() => consumePasswordResetToken(raw, "third-password-123"), /invalide|expiré/i);
	} finally {
		await prisma.user.delete({ where: { id } });
	}
});

test("expired reset token cannot change the password", async () => {
	const id = randomUUID();
	const raw = `reset-${randomUUID()}`;
	await prisma.user.create({ data: { id, email: `reset-${id}@example.com`, username: `reset_${id.slice(0, 8)}`, passwordHash: "old" } });
	try {
		await prisma.passwordResetToken.create({ data: { userId: id, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() - 1_000) } });
		await assert.rejects(() => consumePasswordResetToken(raw, "new-password-123"), /invalide|expiré/i);
		const user = await prisma.user.findUniqueOrThrow({ where: { id } });
		assert.equal(user.passwordHash, "old");
	} finally {
		await prisma.user.delete({ where: { id } });
	}
});
