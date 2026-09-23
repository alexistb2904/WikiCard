import { createHash } from "node:crypto";
import { Queue } from "bullmq";
import { bullConnection } from "./redis.js";

let wikipediaQueue: Queue | undefined;
let auctionQueue: Queue | undefined;
let maintenanceQueue: Queue | undefined;

export function jobKey(prefix: string, value: string): string {
  return `${prefix}-${createHash("sha1").update(value).digest("hex")}`;
}

export function getWikipediaQueue(): Queue {
  wikipediaQueue ??= new Queue("wikipedia", { connection: bullConnection });
  return wikipediaQueue;
}

export function getAuctionQueue(): Queue {
  auctionQueue ??= new Queue("auction", { connection: bullConnection });
  return auctionQueue;
}

export function getMaintenanceQueue(): Queue {
  maintenanceQueue ??= new Queue("maintenance", { connection: bullConnection });
  return maintenanceQueue;
}

export async function closeApiQueues(): Promise<void> {
  const active = [wikipediaQueue, auctionQueue, maintenanceQueue].filter((queue): queue is Queue => Boolean(queue));
  wikipediaQueue = undefined;
  auctionQueue = undefined;
  maintenanceQueue = undefined;
  await Promise.allSettled(active.map((queue) => queue.close()));
}
