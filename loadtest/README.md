# WikiCard load tests

The k6 scenario targets the real collection page hot path and can run either with one demo account or a pool of distinct users.

## 10k concurrent browse VUs

For the cleanest collection-capacity test, prefer pre-authenticated sessions. This avoids turning the run into a login/rate-limit benchmark from one load-generator IP.

Create a local JSON file containing full Cookie headers:

```json
[
  "wikicard_session=...; wikicard_refresh=...",
  "wikicard_session=...; wikicard_refresh=..."
]
```

Then run:

```bash
BROWSE_VUS=10000 \
MARKET_RATE=100 \
MARKET_MAX_VUS=1000 \
SESSIONS_FILE=./loadtest-sessions.json \
BASE_URL=https://cards.example.com/api \
k6 run loadtest/k6.js
```

Provide at least as many distinct sessions as simultaneous VUs for a representative 10k-user test. When the pool is smaller, sessions are reused modulo the pool size.

### Credential-pool fallback

If pre-authenticated sessions are not available, the script can log distinct accounts in once per VU.

Create a local JSON file that is **not committed**:

```json
[
  { "identifier": "load-user-00001@example.test", "password": "..." },
  { "identifier": "load-user-00002@example.test", "password": "..." }
]
```

Run k6 with the credential file mounted/available to k6:

```bash
BROWSE_VUS=10000 \
MARKET_RATE=100 \
MARKET_MAX_VUS=1000 \
USERS_FILE=./loadtest-users.json \
BASE_URL=https://cards.example.com/api \
k6 run loadtest/k6.js
```

For a representative result with `USERS_FILE`, provide at least as many test accounts as simultaneous VUs. Note that a single k6 source IP can intentionally hit login/IP rate limits, so `SESSIONS_FILE` is preferred for measuring the authenticated collection hot path.

The default thresholds require less than 1% failed HTTP requests, global p95 below 500 ms, and collection/market p95 below 400 ms.

## Rate limiting and source IPs

Production keeps an IP-based abuse limiter. A 10k-VU run emitted by one public IP will therefore measure that protection before it measures application capacity.

For a production-like 10k test, use distributed k6 generators with multiple source IPs. Alternatively, run against an isolated staging deployment where the rate-limit policy is intentionally adjusted for the benchmark.

Do not spoof `X-Forwarded-For` to bypass the limiter.
