import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { Client } from "pg";

const LIVE_OPS_MIGRATION = "20260925172000_admin_live_ops_indexes";
const LIVE_OPS_SQL_URL = new URL(`./migrations/${LIVE_OPS_MIGRATION}/migration.sql`, import.meta.url);

function runPrisma(args: string[]) {
	const result = spawnSync("pnpm", ["exec", "prisma", ...args], {
		cwd: process.cwd(),
		env: process.env,
		stdio: "inherit",
	});

	if (result.error) {
		throw result.error;
	}

	return result.status ?? 1;
}

function databaseUrl() {
	const value = process.env.DATABASE_URL?.trim();
	if (!value) {
		throw new Error("DATABASE_URL is required to deploy Prisma migrations");
	}
	return value;
}

async function hasUnresolvedLiveOpsFailure() {
	const client = new Client({ connectionString: databaseUrl() });
	try {
		await client.connect();
		const result = await client.query(
			`SELECT 1
			 FROM "_prisma_migrations"
			 WHERE "migration_name" = $1
			   AND "finished_at" IS NULL
			   AND "rolled_back_at" IS NULL
			 ORDER BY "started_at" DESC
			 LIMIT 1`,
			[LIVE_OPS_MIGRATION],
		);
		return (result.rowCount ?? 0) > 0;
	} catch (error) {
		const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
		if (code === "42P01") return false;
		throw error;
	} finally {
		await client.end().catch(() => undefined);
	}
}

async function applyLiveOpsIndexesOutsideTransaction() {
	const sql = await readFile(LIVE_OPS_SQL_URL, "utf8");
	const statements = sql
		.split(";")
		.map((statement) => statement.trim())
		.filter(Boolean);

	if (statements.length === 0) {
		throw new Error(`Migration ${LIVE_OPS_MIGRATION} contains no SQL statements`);
	}

	for (const statement of statements) {
		if (!/^(?:CREATE|DROP) INDEX CONCURRENTLY\b/i.test(statement)) {
			throw new Error(
				`Refusing to execute non-concurrent statement outside Prisma transaction: ${statement.slice(0, 80)}`,
			);
		}
	}

	const client = new Client({ connectionString: databaseUrl() });
	try {
		await client.connect();
		for (const statement of statements) {
			await client.query(statement);
		}
	} finally {
		await client.end().catch(() => undefined);
	}
}

async function recoverLiveOpsMigration() {
	console.warn(
		`[prisma-deploy] Recovering ${LIVE_OPS_MIGRATION}: PostgreSQL concurrent indexes must run outside Prisma's transaction.`,
	);

	const rolledBack = runPrisma(["migrate", "resolve", "--rolled-back", LIVE_OPS_MIGRATION]);
	if (rolledBack !== 0) {
		throw new Error(`Could not mark ${LIVE_OPS_MIGRATION} as rolled back`);
	}

	await applyLiveOpsIndexesOutsideTransaction();

	const applied = runPrisma(["migrate", "resolve", "--applied", LIVE_OPS_MIGRATION]);
	if (applied !== 0) {
		throw new Error(`Could not mark ${LIVE_OPS_MIGRATION} as applied after creating its indexes`);
	}

	console.warn(`[prisma-deploy] ${LIVE_OPS_MIGRATION} recovered successfully.`);
}

async function main() {
	const firstAttempt = runPrisma(["migrate", "deploy"]);
	if (firstAttempt === 0) return;

	if (!(await hasUnresolvedLiveOpsFailure())) {
		process.exitCode = firstAttempt;
		return;
	}

	await recoverLiveOpsMigration();

	const retry = runPrisma(["migrate", "deploy"]);
	if (retry !== 0) {
		process.exitCode = retry;
	}
}

await main();
