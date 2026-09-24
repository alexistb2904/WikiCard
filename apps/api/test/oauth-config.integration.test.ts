import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { resolveOAuthUser } from "../src/services/oauth.service.js";

const app = await buildApp({ enableRealtime: false });
test.after(async () => {
	await app.close();
});

test("OAuth providers are advertised as disabled when credentials are absent", async () => {
	const response = await app.inject({ method: "GET", url: "/auth/providers" });
	assert.equal(response.statusCode, 200, response.body);
	assert.deepEqual(response.json(), {
		google: { enabled: false },
		discord: { enabled: false },
	});
});

test("disabled OAuth providers redirect back to the landing page without starting a flow", async () => {
	for (const provider of ["google", "discord"]) {
		const response = await app.inject({
			method: "GET",
			url: `/auth/oauth/${provider}/start?intent=register&ageConfirmed=1&rememberMe=1`,
		});
		assert.equal(response.statusCode, 302, response.body);
		const location = String(response.headers.location);
		assert.match(location, /oauth_error=provider_disabled/);
		assert.match(location, new RegExp(`provider=${provider}`));
	}
});


test("a verified OAuth identity can create and then reopen a passwordless WikiCard account", async () => {
	const suffix = randomUUID().slice(0, 8);
	const email = `oauth-${suffix}@example.com`;
	const identity = {
		provider: "google" as const,
		providerAccountId: `google-${suffix}`,
		email,
		emailVerified: true,
		displayName: "OAuth Player",
		username: `oauth_${suffix}`,
		avatarUrl: "https://example.com/avatar.png",
	};

	await assert.rejects(() => resolveOAuthUser(identity, "login", true), /oauth_not_registered/);
	const created = await resolveOAuthUser(identity, "register", true);
	assert.equal(created.created, true);
	const user = await prisma.user.findUniqueOrThrow({
		where: { id: created.id },
		include: { oauthAccounts: true, wallet: true },
	});
	assert.equal(user.passwordEnabled, false);
	assert.equal(user.emailVerifiedAt instanceof Date, true);
	assert.equal(user.oauthAccounts.length, 1);
	assert.equal(user.oauthAccounts[0]?.provider, "google");
	assert.equal(user.wallet?.balance, 1000n);

	const reopened = await resolveOAuthUser(identity, "login", false);
	assert.equal(reopened.id, created.id);
	assert.equal(reopened.created, false);

	await prisma.walletTransaction.deleteMany({ where: { wallet: { userId: created.id } } });
	await prisma.user.delete({ where: { id: created.id } });
});
