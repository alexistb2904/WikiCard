import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { redis } from "../src/lib/redis.js";
import { claimWikipediaScan, cancelWikipediaScan, getActiveWikipediaScan, getWikipediaScan, updateWikipediaScan } from "../src/services/wikipedia-scan.service.js";

test.after(async () => { await redis.quit(); });

test("stopping a scan releases the active slot and late worker updates cannot restart it", async () => {
  const scanId = randomUUID();
  const claimed = await claimWikipediaScan({ scanId, requestedBy: "test" });
  assert.equal(claimed.claimed, true);
  const cancelled = await cancelWikipediaScan(scanId);
  assert.equal(cancelled?.status, "cancelled");
  assert.ok(cancelled?.finishedAt);
  await updateWikipediaScan(scanId, { status: "running", imported: 42 });
  assert.equal((await getWikipediaScan(scanId))?.status, "cancelled");
  assert.equal((await getWikipediaScan(scanId))?.imported, 0);
  assert.equal(await getActiveWikipediaScan(), null);
  const nextId = randomUUID();
  const next = await claimWikipediaScan({ scanId: nextId, requestedBy: "test" });
  assert.equal(next.claimed, true);
  await cancelWikipediaScan(nextId);
});
