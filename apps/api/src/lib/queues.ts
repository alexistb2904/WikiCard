import { Queue } from "bullmq";
import { bullConnection } from "./redis.js";

export const wikipediaQueue = new Queue("wikipedia", { connection: bullConnection });
export const auctionQueue = new Queue("auction", { connection: bullConnection });
export const maintenanceQueue = new Queue("maintenance", { connection: bullConnection });

export async function closeApiQueues(): Promise<void> {
  await Promise.allSettled([
    wikipediaQueue.close(),
    auctionQueue.close(),
    maintenanceQueue.close(),
  ]);
}
