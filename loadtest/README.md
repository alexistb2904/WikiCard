# WikiCard load tests

The k6 scenario targets the real collection page hot path and can run either with one demo account or a pool of distinct users.

## 10k concurrent browse VUs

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

For a representative 10k-user result, provide at least as many test accounts as simultaneous VUs. When the pool is smaller, credentials are reused modulo the pool size.

The default thresholds require less than 1% failed HTTP requests, global p95 below 500 ms, and collection/market p95 below 400 ms.
