# Rate limiting policy

WikiCard uses Redis-backed rate limiting at several layers.

## HTTP safety net

The API keeps a global IP safety net of **1,200 requests/minute/IP**.

This is intentionally higher than the old 240/minute ceiling. The global limiter is a coarse abuse guard, not the main business limiter. It avoids penalizing legitimate users who share a NAT, school, company, VPN or mobile carrier address.

Sensitive unauthenticated authentication routes remain much stricter and IP based.

## Authenticated application routes

Expensive or mutating routes use session-keyed buckets. The session token is hashed before it becomes a rate-limit key.

Representative budgets:

| Area | Budget |
| --- | ---: |
| Heavy reads (collection, market, guilds, leaderboard, Wikipedia search) | 240/min |
| Collection export | 30/min |
| Collection import/verification | 20/min |
| Pack opening | 90/min |
| Market auction writes | 60/min |
| Market bids | 120/min |
| Trades | 30/min |
| Guild writes | 60/min |
| Deck writes | 90/min |
| Quest claims | 30/min |
| Push subscription writes | 30/min |

Authentication attempts, password changes, reports, battle forfeit/scout and similar sensitive operations keep stricter route-specific limits.

## Realtime

Socket.IO does not pass through Fastify HTTP rate limiting.

WikiCard therefore applies Redis-backed per-user limits to realtime events:

- battle actions: 60/min
- battle room joins: 30/min
- market room joins: 30/min

## Portable Collection Protocol partners

Server-to-server protocol traffic is rate limited by normalized partner URL, not by source IP.

This matters because a legitimate partner can naturally send a large burst from one or a few server IPs.

Default weighted policy:

| Operation | Standard trusted partner | Certified partner | Cost |
| --- | ---: | ---: | ---: |
| token exchange | 600 units/min | 6,000 units/min | 1 |
| current collection | 600 units/min | 6,000 units/min | 5 |

A full current-collection request therefore allows approximately:

- **120/min** for a normal trusted partner
- **1,200/min** for a certified partner

The expensive current-collection operation costs more because it rebuilds and signs a fresh collection.

Configure certified partners with:

```env
COLLECTION_CERTIFIED_PARTNERS=https://partner.example/api
```

Every certified partner must also appear in at least one trust list:

```env
COLLECTION_IMPORT_TRUSTED_ISSUERS=
COLLECTION_TRANSFER_TRUSTED_CLIENTS=
```

The API refuses to boot if a certified partner is not trusted.

Unknown/invalid protocol traffic is still IP-limited separately, so exempting valid partner traffic from the global Fastify limit does not create an unlimited anonymous endpoint.

## Operational guidance

Increase certified-partner limits only after reviewing database/Redis latency and collection sizes.

Do not solve partner bursts by increasing the global IP limiter. Partner traffic should scale through partner-specific budgets.

A sustained 429 from a legitimate partner should be investigated before raising limits. Check:

- requests per partner;
- average cards per exported collection;
- PostgreSQL latency;
- Redis latency;
- API CPU;
- response size;
- repeated/replayed authorization attempts.
