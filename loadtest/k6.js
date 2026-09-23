import http from "k6/http";
import { check, sleep } from "k6";
import { Trend } from "k6/metrics";

export const options = {
  scenarios: {
    browse: { executor: "ramping-vus", exec: "browse", stages: [{ duration: "20s", target: 20 }, { duration: "40s", target: 100 }, { duration: "20s", target: 0 }] },
    market: { executor: "constant-arrival-rate", exec: "market", rate: 20, timeUnit: "1s", duration: "1m", preAllocatedVUs: 30, maxVUs: 100 },
  },
  thresholds: { http_req_failed: ["rate<0.01"], http_req_duration: ["p(95)<500"], "http_req_duration{endpoint:collection}": ["p(95)<400"] },
};
const base = __ENV.BASE_URL || "http://localhost:3001";
const collectionLatency = new Trend("collection_latency");

function login() {
  const res = http.post(`${base}/auth/login`, JSON.stringify({ identifier: __ENV.USER || "alice@wikicard.local", password: __ENV.PASSWORD || "WikiCard-Demo-2026!" }), { headers: { "content-type": "application/json" } });
  check(res, { "login 200": (r) => r.status === 200 });
  return res.cookies;
}
function cookieHeader(cookies) { return Object.entries(cookies).flatMap(([name, values]) => values.map((v) => `${name}=${v.value}`)).join("; "); }
export function browse() {
  const cookies = login(); const headers = { Cookie: cookieHeader(cookies) };
  const home = http.get(`${base}/home`, { headers }); check(home, { "home ok": (r) => r.status === 200 });
  const c = http.get(`${base}/cards?page=1&limit=48&owned=true`, { headers, tags: { endpoint: "collection" } }); collectionLatency.add(c.timings.duration); check(c, { "collection ok": (r) => r.status === 200 }); sleep(Math.random() * 2);
}
export function market() {
  const cookies = login(); const headers = { Cookie: cookieHeader(cookies) };
  const r = http.get(`${base}/auctions?limit=50`, { headers }); check(r, { "market ok": (x) => x.status === 200 });
}
