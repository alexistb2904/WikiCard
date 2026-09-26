import { createHash } from "node:crypto";
import { Queue } from "bullmq";
import { queueConnection } from "./redis.js";

let wikipediaQueue: Queue | undefined;
let auctionQueue: Queue | undefined;
let maintenanceQueue: Queue | undefined;
let battleQueue: Queue | undefined;

export function jobKey(prefix: string, value: string): string {
  return `${prefix}-${createHash("sha1").update(value).digest("hex")}`;
}

export function getWikipediaQueue(): Queue {
  wikipediaQueue ??= new Queue("wikipedia", { connection: queueConnection, skipWaitingForReady: false });
  return wikipediaQueue;
}

export function getAuctionQueue(): Queue {
  auctionQueue ??= new Queue("auction", { connection: queueConnection, skipWaitingForReady: false });
  return auctionQueue;
}

export function getMaintenanceQueue(): Queue {
  maintenanceQueue ??= new Queue("maintenance", { connection: queueConnection, skipWaitingForReady: false });
  return maintenanceQueue;
}

export function getBattleQueue(): Queue {
  battleQueue ??= new Queue("battle-arena", { connection: queueConnection, skipWaitingForReady: false });
  return battleQueue;
}

export async function closeApiQueues(): Promise<void> {
  const active = [wikipediaQueue, auctionQueue, maintenanceQueue, battleQueue].filter((queue): queue is Queue => Boolean(queue));
  wikipediaQueue = undefined;
  auctionQueue = undefined;
  maintenanceQueue = undefined;
  battleQueue = undefined;
  await Promise.allSettled(active.map((queue) => queue.close()));
}
