import argon2 from "argon2";
import { prisma } from "../src/lib/prisma.js";

async function main() {
  const email = "admin@wikicard.local";
  const username = "WikiAdmin";
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!password) {
    throw new Error("SEED_ADMIN_PASSWORD is required to seed the administrator account");
  }

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  const user = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      username,
      passwordHash,
      role: "ADMIN",
      status: "ACTIVE",
      packCount: 0,
    },
    update: {
      username,
      passwordHash,
      role: "ADMIN",
      status: "ACTIVE",
    },
  });

  console.log(`[seed] account ready: ${user.email} (${user.username})`);
}

main()
  .catch((error) => {
    console.error("[seed] failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
