import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { captchaProof } from "./auth-test-helpers.js";

const app = await buildApp({ enableRealtime: false });
test.after(async () => {
	await app.close();
});

test("password registration requires a valid single-use local captcha", async () => {
	const suffix = randomUUID().slice(0, 8);
	const email = `captcha-${suffix}@example.com`;
	const base = { email, username: `captcha_${suffix}`, password: "correct-horse-battery-staple", ageConfirmed: true };

	const missing = await app.inject({ method: "POST", url: "/auth/register", payload: base });
	assert.equal(missing.statusCode, 400, missing.body);
	assert.match(missing.body, /anti-bot/i);

	const challenge = await app.inject({ method: "GET", url: "/auth/captcha?purpose=register" });
	assert.equal(challenge.statusCode, 200, challenge.body);
	assert.match(challenge.headers["cache-control"] ?? "", /no-store/);
	const captcha = challenge.json() as { id: string; svg: string; debugAnswer: string };
	assert.match(captcha.svg, /<svg/i);
	assert.ok(captcha.debugAnswer);

	const wrongAnswer = captcha.debugAnswer.toLocaleLowerCase("fr-FR") === "xxxxx" ? "YYYYY" : "XXXXX";
	const wrong = await app.inject({
		method: "POST",
		url: "/auth/register",
		payload: { ...base, captchaId: captcha.id, captchaAnswer: wrongAnswer },
	});
	assert.equal(wrong.statusCode, 400, wrong.body);
	assert.match(wrong.body, /captcha/i);

	const replay = await app.inject({
		method: "POST",
		url: "/auth/register",
		payload: { ...base, captchaId: captcha.id, captchaAnswer: captcha.debugAnswer },
	});
	assert.equal(replay.statusCode, 400, replay.body);

	const proof = await captchaProof(app, "register");
	const created = await app.inject({ method: "POST", url: "/auth/register", payload: { ...base, ...proof } });
	assert.equal(created.statusCode, 201, created.body);
	const userId = created.json().id as string;
	await prisma.walletTransaction.deleteMany({ where: { wallet: { userId } } });
	await prisma.user.delete({ where: { id: userId } });
});

test("captcha purpose cannot be reused across login and registration", async () => {
	const proof = await captchaProof(app, "register");
	const response = await app.inject({
		method: "POST",
		url: "/auth/login",
		payload: { identifier: "nobody@example.com", password: "not-a-real-password", ...proof },
	});
	assert.equal(response.statusCode, 400, response.body);
	assert.match(response.body, /captcha/i);
});
