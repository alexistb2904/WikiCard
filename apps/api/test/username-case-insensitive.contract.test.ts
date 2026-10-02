import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8");

test("username lookups are case-insensitive across user-facing flows", async () => {
	const [auth, oauth, battle, guild, admin, social, profile] = await Promise.all([
		read("../src/routes/auth.routes.ts"),
		read("../src/services/oauth.service.ts"),
		read("../src/services/battle.service.ts"),
		read("../src/routes/guild.routes.ts"),
		read("../src/routes/admin.routes.ts"),
		read("../src/routes/social.routes.ts"),
		read("../src/routes/profile.routes.ts"),
	]);

	assert.match(auth, /username: \{ equals: input\.username, mode: "insensitive" \}/);
	assert.match(auth, /username: \{ equals: input\.identifier, mode: "insensitive" \}/);
	assert.match(auth, /username: \{ equals: username, mode: "insensitive" \}/);
	assert.match(oauth, /username: \{ equals: candidate, mode: "insensitive" \}/);
	assert.match(battle, /username: \{ equals: input\.opponentUsername, mode: "insensitive" \}/);
	assert.match(guild, /username: \{ equals: username, mode: "insensitive" \}/);
	assert.match(admin, /username: \{ equals: change\.username, mode: "insensitive" \}/);
	assert.match(social, /username: \{ equals: identity, mode: "insensitive" \}/);
	assert.match(profile, /username: \{ equals: username, mode: "insensitive" \}/);
});

test("database enforces case-insensitive username uniqueness", async () => {
	const migration = await read("../prisma/migrations/20260926150000_case_insensitive_usernames/migration.sql");
	assert.match(migration, /CREATE UNIQUE INDEX "User_username_ci_key" ON "User" \(LOWER\("username"\)\)/);
});
