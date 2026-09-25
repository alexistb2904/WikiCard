import assert from "node:assert/strict";
import test from "node:test";
import { createApiClient } from "../src/lib/auth-session.ts";

const response = (status: number, body: object = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("expired access is refreshed once and the original request is replayed", async () => {
	let refreshes = 0;
	let authenticated = false;
	const fetcher: typeof fetch = async (input) => {
		const url = String(input);
		if (url.endsWith("/auth/refresh")) {
			refreshes++;
			authenticated = true;
			return response(200);
		}
		return authenticated ? response(200, { ok: true }) : response(401);
	};
	const client = createApiClient("http://api.local", fetcher, () => assert.fail("session should still be active"));
	const [a, b] = await Promise.all([client<{ ok: boolean }>("/me"), client<{ ok: boolean }>("/packs")]);
	assert.deepEqual(a, { ok: true });
	assert.deepEqual(b, { ok: true });
	assert.equal(refreshes, 1);
});

test("failed refresh expires the session and does not loop on auth endpoints", async () => {
	let expired = 0;
	let calls = 0;
	const fetcher: typeof fetch = async () => {
		calls++;
		return response(401, { message: "Session expired" });
	};
	const client = createApiClient("http://api.local", fetcher, () => {
		expired++;
	});
	await assert.rejects(client("/me"));
	assert.equal(calls, 3);
	assert.equal(expired, 1);
	await assert.rejects(client("/auth/login", { method: "POST" }));
	assert.equal(calls, 4);
	assert.equal(expired, 1);
});

test("a refresh completed by another tab keeps the current tab connected", async () => {
	let calls = 0;
	let expired = 0;
	const fetcher: typeof fetch = async () => {
		calls++;
		return calls < 3 ? response(401) : response(200, { ok: true });
	};
	const client = createApiClient("http://api.local", fetcher, () => { expired++; });
	assert.deepEqual(await client("/me"), { ok: true });
	assert.equal(expired, 0);
});

test("a successful authentication re-arms session expiration notifications", async () => {
	let expired = 0;
	const fetcher: typeof fetch = async (input) => {
		const url = String(input);
		if (url.endsWith("/auth/login")) return response(200, { ok: true });
		return response(401, { message: "Session expired" });
	};
	const client = createApiClient("http://api.local", fetcher, () => {
		expired++;
	});

	await assert.rejects(client("/me"));
	assert.equal(expired, 1);

	await client("/auth/login", { method: "POST" });

	await assert.rejects(client("/me"));
	assert.equal(expired, 2);
});


test("transient refresh failure never expires the session", async () => {
	let expired = 0;
	let calls = 0;
	const fetcher: typeof fetch = async (input) => {
		calls++;
		const url = String(input);
		if (url.endsWith("/auth/refresh")) return response(503, { message: "Service temporarily unavailable" });
		return response(401, { message: "Session expired" });
	};
	const client = createApiClient("http://api.local", fetcher, () => {
		expired++;
	});

	await assert.rejects(client("/me"), (error: unknown) => error instanceof Error && error.message === "Impossible de renouveler la session");
	assert.equal(calls, 2);
	assert.equal(expired, 0);
});
