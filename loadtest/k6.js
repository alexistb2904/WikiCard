import http from "k6/http";
import { check, sleep } from "k6";
import { Trend } from "k6/metrics";

const browseTarget = Number(__ENV.BROWSE_VUS || 100);
const marketRate = Number(__ENV.MARKET_RATE || 20);
const maxMarketVus = Math.max(100, Number(__ENV.MARKET_MAX_VUS || 500));

export const options = {
  scenarios: {
    browse: {
      executor: "ramping-vus",
      exec: "browse",
      stages: [
        { duration: "30s", target: Math.max(1, Math.floor(browseTarget * 0.2)) },
        { duration: "1m", target: browseTarget },
        { duration: "1m", target: browseTarget },
        { duration: "30s", target: 0 },
      ],
    },
    market: {
      executor: "constant-arrival-rate",
      exec: "market",
      rate: marketRate,
      timeUnit: "1s",
      duration: "2m",
      preAllocatedVUs: Math.min(maxMarketVus, Math.max(30, marketRate)),
      maxVUs: maxMarketVus,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
    "http_req_duration{endpoint:collection}": ["p(95)<400"],
    "http_req_duration{endpoint:market}": ["p(95)<400"],
  },
};

const base = __ENV.BASE_URL || "http://localhost:3001";
const collectionLatency = new Trend("collection_latency");

function login() {
  const res = http.post(
    `${base}/auth/login`,
    JSON.stringify({
      identifier: __ENV.USER || "alice@wikicard.local",
      password: __ENV.PASSWORD || "WikiCard-Demo-2026!",
    }),
    { headers: { "content-type": "application/json" } },
  );
  check(res, { "login 200": (r) => r.status === 200 });
  return res.cookies;
}

function cookieHeader(cookies) {
  return Object.entries(cookies)
    .flatMap(([name, values]) => values.map((value) => `${name}=${value.value}`))
    .join("; ");
}

export function setup() {
  return { headers: { Cookie: cookieHeader(login()) } };
}

export function browse(data) {
  const packs = http.get(`${base}/packs`, { headers: data.headers, tags: { endpoint: "packs" } });
  check(packs, { "packs ok": (r) => r.status === 200 });

  const collection = http.get(`${base}/cards?owned=true&page=1&limit=24&sort=rarity&direction=desc`, {
    headers: data.headers,
    tags: { endpoint: "collection" },
  });
  collectionLatency.add(collection.timings.duration);
  check(collection, { "collection ok": (r) => r.status === 200 });
  sleep(Math.random() * 2);
}

export function market(data) {
  const response = http.get(`${base}/market?page=1&limit=24`, {
    headers: data.headers,
    tags: { endpoint: "market" },
  });
  check(response, { "market ok": (r) => r.status === 200 });
}
