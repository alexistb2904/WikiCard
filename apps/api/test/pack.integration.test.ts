import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

function cookieHeader(setCookie: string | string[] | undefined): string {
  const rows = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return rows.map((value) => value.split(";", 1)[0]).filter(Boolean).join("; ");
}

test("register -> wallet -> open pack is idempotent", async () => {
  const suffix = randomUUID().slice(0, 8);
  const pageId = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 999));
  const article = await prisma.wikipediaArticle.create({
    data: { pageId, title: `Carte test ${suffix}`, normalizedTitle: `carte test ${suffix}`, url: `https://fr.wikipedia.org/wiki/Test_${suffix}`, hydratedAt: new Date(), statsUpdatedAt: new Date() },
  });
  const definition = await prisma.cardDefinition.create({
    data: { wikipediaArticleId: article.id, rarity: "BASIC", rarityScore: .1, rarityVersion: "test", rarityFactors: {}, attack: 1200, defense: 1300, power: 1250, statsVersion: "test", baseValue: 100n, marketValue: 100n },
  });
  const extras = await Promise.all(Array.from({ length: 4 }, async (_, index) => {
    const extra = await prisma.wikipediaArticle.create({ data: { pageId: pageId + BigInt(index + 1), title: `Carte test ${suffix} ${index + 1}`, normalizedTitle: `carte test ${suffix} ${index + 1}`, url: `https://fr.wikipedia.org/wiki/Test_${suffix}_${index + 1}`, hydratedAt: new Date(), statsUpdatedAt: new Date() } });
    const card = await prisma.cardDefinition.create({ data: { wikipediaArticleId: extra.id, rarity: "BASIC", rarityScore: .1, rarityVersion: "test", rarityFactors: {}, attack: 1200, defense: 1300, power: 1250, statsVersion: "test", baseValue: 100n, marketValue: 100n } });
    return { extra, card };
  }));

  const app = await buildApp();
  try {
    const register = await app.inject({
      method: "POST", url: "/auth/register",
      payload: { email: `player-${suffix}@example.com`, username: `player_${suffix}`, password: "correct-horse-battery-staple" },
    });
    assert.equal(register.statusCode, 201, register.body);
    const cookie = cookieHeader(register.headers["set-cookie"]);
    assert.ok(cookie.includes("wikicard_session="));

    const me = await app.inject({ method: "GET", url: "/me", headers: { cookie } });
    assert.equal(me.statusCode, 200, me.body);
    assert.equal(me.json().wallet.balance, "1000");

    const key = randomUUID();
    const first = await app.inject({ method: "POST", url: "/packs/open", headers: { cookie, "idempotency-key": key } });
    assert.equal(first.statusCode, 200, first.body);
    const firstBody = first.json();
    assert.equal(firstBody.cards.length, 5);
    assert.equal(new Set(firstBody.cards.map((card: { definition: { id: string } }) => card.definition.id)).size, 5, "a pack should not repeat a card while five definitions exist");

    const replay = await app.inject({ method: "POST", url: "/packs/open", headers: { cookie, "idempotency-key": key } });
    assert.equal(replay.statusCode, 200, replay.body);
    assert.equal(replay.json().id, firstBody.id);
    assert.equal(await prisma.packOpening.count({ where: { idempotencyKey: key } }), 1);
  } finally {
    const user = await prisma.user.findUnique({ where: { email: `player-${suffix}@example.com` } });
    if (user) {
      await prisma.packOpening.deleteMany({ where: { userId: user.id } });
      await prisma.walletTransaction.deleteMany({ where: { wallet: { userId: user.id } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
    await prisma.cardDefinition.delete({ where: { id: definition.id } }).catch(() => undefined);
    await prisma.wikipediaArticle.delete({ where: { id: article.id } }).catch(() => undefined);
    for (const { extra, card } of extras) {
      await prisma.cardDefinition.delete({ where: { id: card.id } }).catch(() => undefined);
      await prisma.wikipediaArticle.delete({ where: { id: extra.id } }).catch(() => undefined);
    }
    await app.close();
  }
});
