import { redis } from "../lib/redis.js";
import type { WikipediaRejectionReason } from "./wikipedia-eligibility.js";

const ACTIVE_KEY = "wikicard:wikipedia:scan:active";
const HISTORY_KEY = "wikicard:wikipedia:scan:history";
const TTL_SECONDS = 7 * 24 * 60 * 60;

export type WikipediaScanStatus = "running" | "retrying" | "completed" | "failed";

export interface WikipediaScanSnapshot {
  scanId: string;
  status: WikipediaScanStatus;
  requestedBy: string;
  startedAt: number;
  updatedAt: number;
  finishedAt?: number | undefined;
  pageNumber: number;
  cursor?: string | undefined;
  scanned: number;
  imported: number;
  rejected: number;
  rejectionReasons: Partial<Record<WikipediaRejectionReason, number>>;
  lastError?: string | undefined;
}

function key(scanId: string) {
  return `wikicard:wikipedia:scan:${scanId}`;
}

export async function claimWikipediaScan(input: { scanId: string; requestedBy: string }): Promise<{ claimed: true; scan: WikipediaScanSnapshot } | { claimed: false; scan: WikipediaScanSnapshot | null }> {
  const claimed = await redis.set(ACTIVE_KEY, input.scanId, "EX", TTL_SECONDS, "NX");
  if (claimed !== "OK") {
    const activeId = await redis.get(ACTIVE_KEY);
    const activeScan = activeId ? await getWikipediaScan(activeId) : null;
    if (activeId && !activeScan) {
      await redis.del(ACTIVE_KEY);
      return claimWikipediaScan(input);
    }
    return { claimed: false, scan: activeScan };
  }
  const now = Date.now();
  const scan: WikipediaScanSnapshot = {
    scanId: input.scanId,
    status: "running",
    requestedBy: input.requestedBy,
    startedAt: now,
    updatedAt: now,
    pageNumber: 1,
    scanned: 0,
    imported: 0,
    rejected: 0,
    rejectionReasons: {},
  };
  await saveWikipediaScan(scan);
  return { claimed: true, scan };
}

export async function saveWikipediaScan(scan: WikipediaScanSnapshot): Promise<void> {
  await Promise.all([
    redis.set(key(scan.scanId), JSON.stringify(scan), "EX", TTL_SECONDS),
    redis.zadd(HISTORY_KEY, scan.updatedAt, scan.scanId),
  ]);
  const historySize = await redis.zcard(HISTORY_KEY);
  if (historySize > 30) await redis.zremrangebyrank(HISTORY_KEY, 0, historySize - 31);
}

export async function updateWikipediaScan(scanId: string, patch: Partial<WikipediaScanSnapshot>): Promise<WikipediaScanSnapshot | null> {
  const current = await getWikipediaScan(scanId);
  if (!current) return null;
  const next: WikipediaScanSnapshot = { ...current, ...patch, scanId, updatedAt: Date.now() };
  await saveWikipediaScan(next);
  return next;
}

export async function finishWikipediaScan(scanId: string, status: "completed" | "failed", patch: Partial<WikipediaScanSnapshot> = {}): Promise<WikipediaScanSnapshot | null> {
  const next = await updateWikipediaScan(scanId, { ...patch, status, finishedAt: Date.now() });
  const active = await redis.get(ACTIVE_KEY);
  if (active === scanId) await redis.del(ACTIVE_KEY);
  return next;
}

export async function getWikipediaScan(scanId: string): Promise<WikipediaScanSnapshot | null> {
  const raw = await redis.get(key(scanId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as WikipediaScanSnapshot;
  } catch {
    return null;
  }
}

export async function getActiveWikipediaScan(): Promise<WikipediaScanSnapshot | null> {
  const scanId = await redis.get(ACTIVE_KEY);
  if (!scanId) return null;
  const scan = await getWikipediaScan(scanId);
  if (!scan || scan.status === "completed" || scan.status === "failed") {
    await redis.del(ACTIVE_KEY);
    return null;
  }
  return scan;
}

export async function listWikipediaScans(limit = 10): Promise<WikipediaScanSnapshot[]> {
  const ids = await redis.zrevrange(HISTORY_KEY, 0, Math.max(0, limit - 1));
  if (!ids.length) return [];
  const values = await redis.mget(ids.map(key));
  return values
    .map((raw) => {
      if (!raw) return null;
      try { return JSON.parse(raw) as WikipediaScanSnapshot; } catch { return null; }
    })
    .filter((scan): scan is WikipediaScanSnapshot => Boolean(scan));
}
