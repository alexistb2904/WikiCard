import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { env } from "../src/lib/config.js";
import { prisma } from "../src/lib/prisma.js";
import { captchaProof } from "./auth-test-helpers.js";

function cookies(response: { headers: Record<string, unknown> }): string {
  const header = response.headers["set-cookie"];
  return (Array.isArray(header) ? header : header ? [header] : []).map((item) => String(item).split(";", 1)[0]).join("; ");
}

const app = await buildApp({ enableRealtime: false });
test.after(async () => { await app.close(); });

test("session cookies persist for ten hours or thirty days with remember me", async () => {
  for (const rememberMe of [false, true]) {
    const suffix = randomUUID().slice(0, 8);
    const email = `session-${suffix}@example.com`;
    const proof = await captchaProof(app, "register");
    const registered = await app.inject({ method: "POST", url: "/auth/register", payload: { email, username: `session_${suffix}`, password: "correct-horse-battery-staple", rememberMe, ageConfirmed: true, ...proof } });
    assert.equal(registered.statusCode, 201, registered.body);
    const userId = registered.json().id as string;
    try {
      const cookieRows = registered.headers["set-cookie"] as string[];
      const sessionCookie = cookieRows.find((row) => row.startsWith("wikicard_session="));
      const refreshCookie = cookieRows.find((row) => row.startsWith("wikicard_refresh="));
      assert.ok(sessionCookie);
      assert.ok(refreshCookie);
      const expectedSessionTtlSeconds = rememberMe ? env.REFRESH_TTL_SECONDS : env.STANDARD_SESSION_TTL_SECONDS;
      const expectedAccessTtlSeconds = Math.min(env.ACCESS_TTL_SECONDS, expectedSessionTtlSeconds);
      assert.match(sessionCookie, new RegExp(`Max-Age=${expectedAccessTtlSeconds}`, "i"));
      assert.match(refreshCookie, new RegExp(`Max-Age=${expectedSessionTtlSeconds}`, "i"));
      const oldCookie = cookies(registered);
      const firstSession = await prisma.session.findFirstOrThrow({ where: { userId, revokedAt: null } });
      assert.equal(firstSession.rememberMe, rememberMe);
      assert.ok(Math.abs(firstSession.expiresAt.getTime() - firstSession.createdAt.getTime() - expectedAccessTtlSeconds * 1000) < 2_000);
      assert.ok(Math.abs(firstSession.refreshExpiresAt.getTime() - firstSession.createdAt.getTime() - expectedSessionTtlSeconds * 1000) < 2_000);
      await prisma.session.update({ where: { id: firstSession.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      assert.equal((await app.inject({ method: "GET", url: "/me", headers: { cookie: oldCookie } })).statusCode, 401);
      const refreshed = await app.inject({ method: "POST", url: "/auth/refresh", headers: { cookie: oldCookie } });
      assert.equal(refreshed.statusCode, 200, refreshed.body);
      const renewedCookie = cookies(refreshed);
      assert.equal((await app.inject({ method: "GET", url: "/me", headers: { cookie: renewedCookie } })).statusCode, 200);
      assert.equal((await app.inject({ method: "POST", url: "/auth/refresh", headers: { cookie: oldCookie } })).statusCode, 401);
      const refreshedSession = await prisma.session.findFirstOrThrow({ where: { userId, revokedAt: null } });
      assert.equal(refreshedSession.rememberMe, rememberMe);
      assert.equal(refreshedSession.refreshExpiresAt.getTime(), firstSession.refreshExpiresAt.getTime());
      const logout = await app.inject({ method: "POST", url: "/auth/logout", headers: { cookie: renewedCookie } });
      assert.equal(logout.statusCode, 200, logout.body);
      assert.equal((await app.inject({ method: "POST", url: "/auth/refresh", headers: { cookie: renewedCookie } })).statusCode, 401);
    } finally {
      await prisma.walletTransaction.deleteMany({ where: { wallet: { userId } } });
      await prisma.user.delete({ where: { id: userId } });
    }
  }
});
