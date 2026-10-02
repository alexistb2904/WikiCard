import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client.js";
import { env } from "./config.js";

const adapter = new PrismaPg({
	connectionString: env.DATABASE_URL,
	max: env.DATABASE_POOL_MAX,
	connectionTimeoutMillis: env.DATABASE_POOL_TIMEOUT_MS,
	idleTimeoutMillis: env.DATABASE_POOL_IDLE_MS,
});
export const prisma = new PrismaClient({ adapter });
