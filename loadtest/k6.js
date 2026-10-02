import http from "k6/http";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";
import { Trend } from "k6/metrics";

const browseTarget = Number(__ENV.BROWSE_VUS || 100);
const marketRate = Number(__ENV.MARKET_RATE || 20);
const maxMarketVus = Math.max(100, Number(__ENV.MARKET_MAX_VUS || 500));
const sessionPool = __ENV.SESSIONS_FILE
  ? new SharedArray("wikicard-load-sessions", () => {
      const parsed = JSON.parse(open(__ENV.SESSIONS_FILE));
      if (!Array.isArray(parsed) || !parsed.length) throw new Error("SESSIONS_FILE must contain a non-empty JSON array");
      return parsed.map((entry, index) => {
        const cookie = typeof entry === "string" ? entry : entry?.cookie;
        if (typeof cookie !== "string" || !cookie.trim()) throw new Error(`Invalid session cookie at SESSIONS_FILE index ${index}`);
        return cookie.trim();
      });
    })
  : [];

const userPool = __ENV.USERS_FILE
  ? new SharedArray("wikicard-load-users", () => {
      const parsed = JSON.parse(open(__ENV.USERS_FILE));
      if (!Array.isArray(parsed) || !parsed.length) throw new Error("USERS_FILE must contain a non-empty JSON array");
      return parsed.map((entry, index) => {
        if (!entry || typeof entry.identifier !== "string" || typeof entry.password !== "string") {
          throw new Error(`Invalid credential at USERS_FILE index ${index}`);
        }
        return { identifier: entry.identifier, password: entry.password };
      });
    })
  : [];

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
    "http_req_duration{endpoint:quests}": ["p(95)<300"],
    "http_req_duration{endpoint:market}": ["p(95)<400"],
  },
};

const base = __ENV.BASE_URL || "http://localhost:3001";
const collectionLatency = new Trend("collection_latency");
let vuHeaders = null;

function login(credentials) {
  const res = http.post(
    `${base}/auth/login`,
    JSON.stringify(credentials),
    { headers: { "content-type": "application/json" } },
  );
  check(res, { "login 200": (r) => r.status === 200 });
  if (res.status !== 200) throw new Error(`Login failed for ${credentials.identifier}: ${res.status}`);
  return res.cookies;
}

function cookieHeader(cookies) {
  return Object.entries(cookies)
    .flatMap(([name, values]) => values.map((value) => `${name}=${value.value}`))
    .join("; ");
}

function defaultCredentials() {
  return {
    identifier: __ENV.USER || "alice@wikicard.local",
    password: __ENV.PASSWORD || "WikiCard-Demo-2026!",
  };
}

function headersForVu(fallbackHeaders) {
  if (vuHeaders) return vuHeaders;
  if (sessionPool.length) {
    vuHeaders = { Cookie: sessionPool[(__VU - 1) % sessionPool.length] };
    return vuHeaders;
  }
  if (userPool.length) {
    const credentials = userPool[(__VU - 1) % userPool.length];
    vuHeaders = { Cookie: cookieHeader(login(credentials)) };
    return vuHeaders;
  }
  return fallbackHeaders;
}

export function setup() {
  if (sessionPool.length) return { headers: null, pooledSessions: sessionPool.length, pooledUsers: 0 };
  if (userPool.length) return { headers: null, pooledSessions: 0, pooledUsers: userPool.length };
  return { headers: { Cookie: cookieHeader(login(defaultCredentials())) }, pooledSessions: 0, pooledUsers: 0 };
}

export function browse(data) {
  const headers = headersForVu(data.headers);
  const packs = http.get(`${base}/packs`, { headers, tags: { endpoint: "packs" } });
  check(packs, { "packs ok": (r) => r.status === 200 });

  const collection = http.get(`${base}/cards?owned=true&page=1&limit=24&sort=rarity&direction=desc`, {
    headers,
    tags: { endpoint: "collection" },
  });
  collectionLatency.add(collection.timings.duration);
  check(collection, { "collection ok": (r) => r.status === 200 });

  const quests = http.get(`${base}/quests`, {
    headers,
    tags: { endpoint: "quests" },
  });
  check(quests, { "quests ok": (r) => r.status === 200 });
  sleep(Math.random() * 2);
}

export function market(data) {
  const headers = headersForVu(data.headers);
  const response = http.get(`${base}/market?page=1&limit=24`, {
    headers,
    tags: { endpoint: "market" },
  });
  check(response, { "market ok": (r) => r.status === 200 });
}
