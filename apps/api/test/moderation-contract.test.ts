import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const routesUrl = new URL("../src/routes/moderation.routes.ts", import.meta.url);
const schemaUrl = new URL("../prisma/schema.prisma", import.meta.url);
const migrationUrl = new URL("../prisma/migrations/20260925155200_moderation_system/migration.sql", import.meta.url);
const appUrl = new URL("../src/app.ts", import.meta.url);
const moderationServiceUrl = new URL("../src/services/content-moderation.service.ts", import.meta.url);
const registrationGuardUrl = new URL("../src/services/registration-guard.service.ts", import.meta.url);
const socialRoutesUrl = new URL("../src/routes/social.routes.ts", import.meta.url);
const notificationServiceUrl = new URL("../src/services/notification.service.ts", import.meta.url);

test("reports support cards, profiles and messages with bounded evidence", async () => {
	const source = await readFile(routesUrl, "utf8");
	assert.match(source, /z\.enum\(\["CARD", "PROFILE", "MESSAGE"\]\)/);
	assert.match(source, /message\.senderId !== reporterId && message\.recipientId !== reporterId/);
	assert.match(source, /24 \* 60 \* 60 \* 1000/);
	assert.match(source, /take: 250/);
	assert.match(source, /contextHours: 24/);
	assert.match(source, /targetType: input\.targetType/);
});

test("moderation queue is paginated, indexed and list payloads omit heavy snapshots", async () => {
	const [source, schema, migration] = await Promise.all([
		readFile(routesUrl, "utf8"),
		readFile(schemaUrl, "utf8"),
		readFile(migrationUrl, "utf8"),
	]);
	assert.match(source, /limit: z\.coerce\.number\(\)\.int\(\)\.min\(1\)\.max\(100\)\.default\(50\)/);
	assert.match(source, /orderBy: \[\{ priority: "desc" \}, \{ createdAt: "asc" \}\]/);
	assert.doesNotMatch(source.slice(source.indexOf("prisma.moderationReport.findMany"), source.indexOf("prisma.moderationReport.count")), /snapshot: true/);
	assert.match(schema, /model ModerationReport/);
	assert.match(schema, /@@index\(\[status, priority\(sort: Desc\), createdAt\]\)/);
	assert.match(migration, /ModerationReport_status_priority_createdAt_idx/);
});

test("global content moderation excludes passwords and report evidence but protects usernames", async () => {
	const [service, app] = await Promise.all([readFile(moderationServiceUrl, "utf8"), readFile(appUrl, "utf8")]);
	assert.match(service, /"password"/);
	assert.match(service, /url\.startsWith\("\/reports"\)/);
	assert.match(service, /url\.startsWith\("\/admin\/reports"\)/);
	assert.match(service, /assertSafeUsername/);
	assert.match(service, /confusableSkeleton/);
	assert.match(service, /RESERVED_USERNAME_TOKENS/);
	assert.match(app, /validateUserGeneratedBody\(request\.url, request\.body\)/);
});

test("account creation guard is durable and serialized", async () => {
	const [guard, schema] = await Promise.all([readFile(registrationGuardUrl, "utf8"), readFile(schemaUrl, "utf8")]);
	assert.match(guard, /REGISTRATION_LIMIT = 5/);
	assert.match(guard, /redis\.set\(lockKey, lockToken, "PX", LOCK_TTL_MS, "NX"\)/);
	assert.match(guard, /prisma\.user\.count\(\{ where: \{ registrationIpHash \} \}\)/);
	assert.match(schema, /registrationIpHash\s+String\?/);
	assert.match(schema, /@@index\(\[registrationIpHash\]\)/);
});

test("mutations validate browser origin and social spam surfaces are rate limited", async () => {
	const [app, social] = await Promise.all([readFile(appUrl, "utf8"), readFile(socialRoutesUrl, "utf8")]);
	assert.match(app, /request\.headers\.origin/);
	assert.match(app, /Origine de requête non autorisée/);
	assert.match(app, /bodyLimit: 1_048_576/);
	assert.match(social, /friends\/:friendId\/messages", \{ config: \{ rateLimit/);
	assert.match(social, /friends\/requests", \{ config: \{ rateLimit/);
});


test("closing a moderation report notifies its reporter with the resolution", async () => {
	const [routes, notifications] = await Promise.all([readFile(routesUrl, "utf8"), readFile(notificationServiceUrl, "utf8")]);
	assert.match(routes, /closingTransition = closing && before\.status !== "RESOLVED" && before\.status !== "DISMISSED"/);
	assert.match(routes, /MODERATION_REPORT_DISMISSED/);
	assert.match(routes, /MODERATION_REPORT_RESOLVED/);
	assert.match(routes, /Réponse de la modération/);
	assert.match(routes, /userId: before\.reporterId/);
	assert.match(routes, /publishNotification\(result\.notification\)/);
	assert.match(routes, /prisma\.\$transaction\(async \(tx\)/);
	assert.match(notifications, /export function publishNotification/);
	assert.match(notifications, /sendNotificationPush/);
	assert.match(notifications, /emitToUser/);
});
