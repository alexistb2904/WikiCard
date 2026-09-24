import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../src/app.js";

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
