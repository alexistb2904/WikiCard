import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

function cookieHeader(setCookie: string | string[] | undefined): string {
  const rows = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return rows.map((value) => value.split(";", 1)[0]).filter(Boolean).join("; ");
}

async function register(app: Awaited<ReturnType<typeof buildApp>>, prefix: string) {
  const suffix = randomUUID().slice(0, 8);
  const email = `${prefix}-${suffix}@example.com`;
  const username = `${prefix}_${suffix}`;
  const response = await app.inject({
    method: "POST",
    url: "/auth/register",
    payload: { email, username, password: "correct-horse-battery-staple" },
  });
  assert.equal(response.statusCode, 201, response.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  return { user, email, username, cookie: cookieHeader(response.headers["set-cookie"]) };
}

async function cleanupUsers(ids: string[]) {
  await prisma.walletTransaction.deleteMany({ where: { wallet: { userId: { in: ids } } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

const app = await buildApp();
test.after(async () => { await app.close(); });

test("quest administration endpoints are not registered", async () => {
  const admin = await register(app, "adminquests");
  await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });
  try {
    assert.equal((await app.inject({ method: "GET", url: "/admin/quests", headers: { cookie: admin.cookie } })).statusCode, 404);
    assert.equal((await app.inject({ method: "PATCH", url: `/admin/quests/${randomUUID()}`, headers: { cookie: admin.cookie } })).statusCode, 404);
  } finally {
    await cleanupUsers([admin.user.id]);
  }
});

test("admin can inspect and operate a player account", async () => {
  const admin = await register(app, "admin");
  const target = await register(app, "target");
  await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });

  try {
    const detail = await app.inject({ method: "GET", url: `/admin/users/${target.user.id}`, headers: { cookie: admin.cookie } });
    assert.equal(detail.statusCode, 200, detail.body);
    const body = detail.json();
    assert.equal(body.user.username, target.username);
    assert.equal(body.user.email, target.email);
    assert.ok(Array.isArray(body.walletTransactions));
    assert.ok(Array.isArray(body.sessions));
    assert.ok(Array.isArray(body.cards));
    assert.ok(Array.isArray(body.decks));
    assert.ok(Array.isArray(body.packOpenings));

    const progression = await app.inject({
      method: "PATCH",
      url: `/admin/users/${target.user.id}/progression`,
      headers: { cookie: admin.cookie },
      payload: { xp: 4321, level: 9, packCount: 17, pityCounter: 4, wins: 12, losses: 3, reason: "Correction support joueur" },
    });
    assert.equal(progression.statusCode, 200, progression.body);
    const changed = await prisma.user.findUniqueOrThrow({ where: { id: target.user.id } });
    assert.equal(changed.xp, 4321);
    assert.equal(changed.level, 9);
    assert.equal(changed.packCount, 17);
    assert.equal(changed.pityCounter, 4);

    const revoke = await app.inject({
      method: "POST",
      url: `/admin/users/${target.user.id}/sessions/revoke`,
      headers: { cookie: admin.cookie },
      payload: { reason: "Déconnexion de sécurité demandée" },
    });
    assert.equal(revoke.statusCode, 200, revoke.body);
    const me = await app.inject({ method: "GET", url: "/me", headers: { cookie: target.cookie } });
    assert.equal(me.statusCode, 401);
  } finally {
    await cleanupUsers([admin.user.id, target.user.id]);
  }
});

test("admin can grant and remove a card instance from a player inventory", async () => {
  const admin = await register(app, "admincard");
  const target = await register(app, "collector");
  await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });
  const pageId = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 999));
  const article = await prisma.wikipediaArticle.create({
    data: {
      pageId,
      title: `Admin card ${pageId}`,
      normalizedTitle: `admin card ${pageId}`,
      url: `https://fr.wikipedia.org/wiki/Admin_card_${pageId}`,
      imageUrl: "https://upload.wikimedia.org/admin-test.jpg",
      extract: "Article de test suffisamment long et illustré pour valider les opérations administrateur sur un inventaire de joueur WikiCard.",
      articleLength: 2_000,
    },
  });
  const definition = await prisma.cardDefinition.create({
    data: {
      wikipediaArticleId: article.id,
      rarity: "RARE",
      rarityScore: .5,
      rarityVersion: "test",
      rarityFactors: {},
      attack: 2200,
      defense: 2100,
      power: 2150,
      statsVersion: "test",
      baseValue: 500n,
      marketValue: 500n,
    },
  });

  try {
    const grant = await app.inject({
      method: "POST",
      url: `/admin/cards/${definition.id}/grant`,
      headers: { cookie: admin.cookie },
      payload: { recipient: target.user.id, quantity: 2, reason: "Compensation support joueur" },
    });
    assert.equal(grant.statusCode, 200, grant.body);
    const instances = await prisma.cardInstance.findMany({ where: { ownerId: target.user.id, cardDefinitionId: definition.id } });
    assert.equal(instances.length, 2);

    const cardDetail = await app.inject({ method: "GET", url: `/admin/cards/${definition.id}`, headers: { cookie: admin.cookie } });
    assert.equal(cardDetail.statusCode, 200, cardDetail.body);
    assert.equal(cardDetail.json().definition.id, definition.id);
    assert.equal(cardDetail.json().instances.length, 2);

    const lock = await app.inject({
      method: "PATCH",
      url: `/admin/card-instances/${instances[1]!.id}`,
      headers: { cookie: admin.cookie },
      payload: { locked: true, reason: "Gel support temporaire de la carte" },
    });
    assert.equal(lock.statusCode, 200, lock.body);
    assert.equal((await prisma.cardInstance.findUniqueOrThrow({ where: { id: instances[1]!.id } })).status, "LOCKED");

    const unlock = await app.inject({
      method: "PATCH",
      url: `/admin/card-instances/${instances[1]!.id}`,
      headers: { cookie: admin.cookie },
      payload: { locked: false, reason: "Fin du gel support temporaire" },
    });
    assert.equal(unlock.statusCode, 200, unlock.body);
    assert.equal((await prisma.cardInstance.findUniqueOrThrow({ where: { id: instances[1]!.id } })).status, "AVAILABLE");

    const remove = await app.inject({
      method: "DELETE",
      url: `/admin/users/${target.user.id}/cards/${instances[0]!.id}`,
      headers: { cookie: admin.cookie },
      payload: { reason: "Retrait manuel après attribution erronée" },
    });
    assert.equal(remove.statusCode, 200, remove.body);
    assert.equal(await prisma.cardInstance.count({ where: { id: instances[0]!.id } }), 0);
  } finally {
    await prisma.cardInstance.deleteMany({ where: { ownerId: target.user.id, cardDefinitionId: definition.id } });
    await prisma.cardDefinition.delete({ where: { id: definition.id } }).catch(() => undefined);
    await prisma.wikipediaArticle.delete({ where: { id: article.id } }).catch(() => undefined);
    await cleanupUsers([admin.user.id, target.user.id]);
  }
});

test("admin account deletion anonymizes the player and revokes access", async () => {
  const admin = await register(app, "admindelete");
  const target = await register(app, "delete");
  await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });

  try {
    const identityEdit = await app.inject({
      method: "PATCH",
      url: `/admin/users/${target.user.id}`,
      headers: { cookie: admin.cookie },
      payload: { avatarUrl: "https://example.com/avatar.png", reason: "Prépare le compte avant suppression RGPD" },
    });
    assert.equal(identityEdit.statusCode, 200, identityEdit.body);

    const response = await app.inject({
      method: "DELETE",
      url: `/admin/users/${target.user.id}`,
      headers: { cookie: admin.cookie },
      payload: { reason: "Demande de suppression traitée par le support" },
    });
    assert.equal(response.statusCode, 200, response.body);
    const deleted = await prisma.user.findUniqueOrThrow({ where: { id: target.user.id } });
    assert.equal(deleted.status, "DELETED");
    assert.equal(deleted.email, `deleted+${target.user.id}@invalid.wikicard`);
    assert.equal(deleted.avatarUrl, null);
    assert.notEqual(deleted.username, target.username);

    const me = await app.inject({ method: "GET", url: "/me", headers: { cookie: target.cookie } });
    assert.equal(me.statusCode, 401);
    const audit = await prisma.auditLog.findFirst({ where: { action: "USER_DELETE", targetId: target.user.id }, orderBy: { createdAt: "desc" } });
    assert.ok(audit);
    const identityAudit = await prisma.auditLog.findFirst({ where: { action: "USER_UPDATE", targetId: target.user.id }, orderBy: { createdAt: "desc" } });
    assert.deepEqual(identityAudit?.before, { redacted: true });
    assert.deepEqual(identityAudit?.after, { redacted: true });

    const progression = await app.inject({
      method: "PATCH",
      url: `/admin/users/${target.user.id}/progression`,
      headers: { cookie: admin.cookie },
      payload: { packCount: 5, reason: "Tentative de réactivation interdite" },
    });
    assert.equal(progression.statusCode, 409);

    const reactivationEdit = await app.inject({
      method: "PATCH",
      url: `/admin/users/${target.user.id}`,
      headers: { cookie: admin.cookie },
      payload: { status: "ACTIVE", reason: "Tentative de réactivation interdite" },
    });
    assert.equal(reactivationEdit.statusCode, 409);

    const credits = await app.inject({
      method: "POST",
      url: `/admin/users/${target.user.id}/credits`,
      headers: { cookie: admin.cookie },
      payload: { amount: "50", reason: "Tentative crédit compte supprimé", idempotencyKey: randomUUID() },
    });
    assert.equal(credits.statusCode, 409);
  } finally {
    await cleanupUsers([admin.user.id, target.user.id]);
  }
});
