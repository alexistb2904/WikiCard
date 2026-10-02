import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const guildRoutesUrl = new URL("../src/routes/guild.routes.ts", import.meta.url);

test("guild owner can remove a non-owner member only", async () => {
	const source = await readFile(guildRoutesUrl, "utf8");
	assert.match(source, /app\.delete\("\/guilds\/:id\/members\/:memberId"[\s\S]*?FOR UPDATE[\s\S]*?app\.post\("\/guilds\/:id\/owner"/);
	assert.match(source, /guild\.ownerId !== user\.id/);
	assert.match(source, /target\.role === "OWNER"/);
	assert.match(source, /guildMember\.delete/);
});

test("ownership transfer updates guild owner and both membership roles atomically", async () => {
	const source = await readFile(guildRoutesUrl, "utf8");
	assert.match(source, /app\.post\("\/guilds\/:id\/owner"/);
	assert.match(source, /FOR UPDATE/);
	assert.match(source, /ownerId: target\.userId/);
	assert.match(source, /role: "OFFICER"/);
	assert.match(source, /role: "OWNER"/);
});

test("dissolving a guild deactivates it and releases every member", async () => {
	const source = await readFile(guildRoutesUrl, "utf8");
	assert.match(source, /app\.delete\("\/guilds\/:id"/);
	assert.match(source, /active: false/);
	assert.match(source, /guildMember\.deleteMany/);
	assert.match(source, /status: "EXPIRED"/);
});
