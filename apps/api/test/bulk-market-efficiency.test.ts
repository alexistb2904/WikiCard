import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cardRoutesUrl = new URL("../src/routes/card.routes.ts", import.meta.url);
const serverSaleUrl = new URL("../src/services/card-server-sale.service.ts", import.meta.url);
const marketRoutesUrl = new URL("../src/routes/market.routes.ts", import.meta.url);
const marketServiceUrl = new URL("../src/services/market.service.ts", import.meta.url);

test("bulk collection actions use bounded payloads and legitimate-use rate limits", async () => {
	const [routes, sale] = await Promise.all([readFile(cardRoutesUrl, "utf8"), readFile(serverSaleUrl, "utf8")]);
	assert.match(routes, /"\/collection\/server-sale\/bulk"[\s\S]*?max:\s*24,[\s\S]*?definitionIds: z\.array\(z\.string\(\)\.uuid\(\)\)\.min\(1\)\.max\(50\)/);
	assert.match(routes, /"\/collection\/recycle\/bulk"[\s\S]*?max:\s*24/);
	assert.match(routes, /"\/collection\/:instanceId\/server-sale"[\s\S]*?max:\s*90/);
	assert.match(routes, /"\/collection\/:instanceId\/recycle"[\s\S]*?max:\s*90/);
	assert.match(sale, /BULK_ORIGIN = "CardServerSaleBulk"/);
	assert.match(sale, /Prisma\.join\(candidates\.map/);
	assert.match(sale, /walletTransaction\.create/);
	assert.match(sale, /cardInstance\.updateMany/);
});

test("auction list bounds bid history and realtime updates include bidder details", async () => {
	const [routes, service] = await Promise.all([readFile(marketRoutesUrl, "utf8"), readFile(marketServiceUrl, "utf8")]);
	assert.match(routes, /bids:\s*\{[\s\S]*?orderBy:\s*\{ createdAt: "desc" \}[\s\S]*?take:\s*5/);
	assert.match(routes, /bidder:\s*\{ select:\s*\{ id: true, username: true, avatarUrl: true, publicAvatarVisible: true \} \}/);
	assert.match(routes, /"\/market\/auctions\/batch"[\s\S]*?max:\s*30/);
	assert.match(routes, /"\/market\/auctions\/:id\/bids"[\s\S]*?max:\s*120/);
	assert.match(service, /bid:\s*emittedBid\.bid/);
	assert.match(service, /publicAvatarVisible \? bidder\.avatarUrl : null/);
});
