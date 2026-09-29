import assert from "node:assert/strict";
import test from "node:test";
import { RATE_LIMITS, protocolPartnerRateLimitPolicyForTier } from "../src/lib/rate-limit.js";

test("global business profiles keep heavy reads and writes bounded", () => {
	assert.equal(RATE_LIMITS.heavyRead.max, 240);
	assert.equal(RATE_LIMITS.collectionExport.max, 30);
	assert.equal(RATE_LIMITS.collectionImport.max, 20);
	assert.equal(RATE_LIMITS.packOpen.max, 90);
	assert.equal(RATE_LIMITS.marketBid.max, 120);
	assert.equal(RATE_LIMITS.tradeWrite.max, 30);
});

test("certified protocol partners receive a 10x server-to-server budget", () => {
	const standardToken = protocolPartnerRateLimitPolicyForTier(false, "token");
	const certifiedToken = protocolPartnerRateLimitPolicyForTier(true, "token");
	const standardCurrent = protocolPartnerRateLimitPolicyForTier(false, "current");
	const certifiedCurrent = protocolPartnerRateLimitPolicyForTier(true, "current");

	assert.deepEqual(standardToken, { certified: false, max: 600, cost: 1 });
	assert.deepEqual(certifiedToken, { certified: true, max: 6_000, cost: 1 });
	assert.deepEqual(standardCurrent, { certified: false, max: 600, cost: 5 });
	assert.deepEqual(certifiedCurrent, { certified: true, max: 6_000, cost: 5 });

	assert.equal(Math.floor(standardCurrent.max / standardCurrent.cost), 120);
	assert.equal(Math.floor(certifiedCurrent.max / certifiedCurrent.cost), 1_200);
});
