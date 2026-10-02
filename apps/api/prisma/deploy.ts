import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { Client } from "pg";

const CONCURRENT_INDEX_MIGRATIONS = [
	"20260925172000_admin_live_ops_indexes",
	"20260926151000_collection_loading_index",
] as const;

const RECOVERABLE_TRANSACTIONAL_MIGRATIONS = [
	"20260927162500_collection_rarity_stats",
] as const;

function migrationSqlUrl(migration: string) {
	return new URL(`./migrations/${migration}/migration.sql`, import.meta.url);
}

function runPrisma(args: string[]) {
	const result = spawnSync("pnpm", ["exec", "prisma", ...args], {
		cwd: process.cwd(),
		env: process.env,
		stdio: "inherit",
	});

	if (result.error) throw result.error;
	return result.status ?? 1;
}

function databaseUrl() {
	const value = process.env.DATABASE_URL?.trim();
	if (!value) throw new Error("DATABASE_URL is required to deploy Prisma migrations");
	return value;
}

async function unresolvedMigration(migrations: readonly string[]): Promise<string | null> {
	const client = new Client({ connectionString: databaseUrl() });
	try {
		await client.connect();
		const result = await client.query<{ migration_name: string }>(
			`SELECT "migration_name"
			 FROM "_prisma_migrations"
			 WHERE "migration_name" = ANY($1::text[])
			   AND "finished_at" IS NULL
			   AND "rolled_back_at" IS NULL
			 ORDER BY "started_at" ASC
			 LIMIT 1`,
			[migrations],
		);
		return result.rows[0]?.migration_name ?? null;
	} catch (error) {
		const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
		if (code === "42P01") return null;
		throw error;
	} finally {
		await client.end().catch(() => undefined);
	}
}

async function unresolvedConcurrentMigration(): Promise<string | null> {
	return unresolvedMigration(CONCURRENT_INDEX_MIGRATIONS);
}

async function applyConcurrentIndexesOutsideTransaction(migration: string) {
	const sql = await readFile(migrationSqlUrl(migration), "utf8");
	const statements = sql
		.split(";")
		.map((statement) => statement.trim())
		.filter(Boolean);

	if (statements.length === 0) throw new Error(`Migration ${migration} contains no SQL statements`);

	for (const statement of statements) {
		if (!/^(?:CREATE|DROP) INDEX CONCURRENTLY\b/i.test(statement)) {
			throw new Error(`Refusing to execute non-concurrent statement outside Prisma transaction: ${statement.slice(0, 80)}`);
		}
	}

	const client = new Client({ connectionString: databaseUrl() });
	try {
		await client.connect();
		for (const statement of statements) await client.query(statement);
	} finally {
		await client.end().catch(() => undefined);
	}
}

async function recoverConcurrentMigration(migration: string) {
	console.warn(`[prisma-deploy] Recovering ${migration}: PostgreSQL concurrent indexes must run outside Prisma's transaction.`);

	const rolledBack = runPrisma(["migrate", "resolve", "--rolled-back", migration]);
	if (rolledBack !== 0) throw new Error(`Could not mark ${migration} as rolled back`);

	await applyConcurrentIndexesOutsideTransaction(migration);

	const applied = runPrisma(["migrate", "resolve", "--applied", migration]);
	if (applied !== 0) throw new Error(`Could not mark ${migration} as applied after creating its indexes`);

	console.warn(`[prisma-deploy] ${migration} recovered successfully.`);
}

async function recoverTransactionalMigration(migration: string) {
	console.warn(`[prisma-deploy] Recovering ${migration}: previous deployment failed before the transactional migration completed.`);
	const rolledBack = runPrisma(["migrate", "resolve", "--rolled-back", migration]);
	if (rolledBack !== 0) throw new Error(`Could not mark ${migration} as rolled back`);
}

async function main() {
	const maxAttempts = CONCURRENT_INDEX_MIGRATIONS.length + RECOVERABLE_TRANSACTIONAL_MIGRATIONS.length + 1;
	for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
		const status = runPrisma(["migrate", "deploy"]);
		if (status === 0) return;

		const transactionalMigration = await unresolvedMigration(RECOVERABLE_TRANSACTIONAL_MIGRATIONS);
		if (transactionalMigration) {
			await recoverTransactionalMigration(transactionalMigration);
			continue;
		}

		const concurrentMigration = await unresolvedConcurrentMigration();
		if (concurrentMigration) {
			await recoverConcurrentMigration(concurrentMigration);
			continue;
		}

		process.exitCode = status;
		return;
	}
	process.exitCode = 1;
}

await main();
