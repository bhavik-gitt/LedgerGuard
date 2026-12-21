# LedgerGuard billing core

This package contains the usage pricing and retry logic, a synthetic dataset and a MongoDB/Redis adapter. Run the following commands in the backend directory with Node 24.24 and npm.

## Local checks


    npm ci
    npm run check
    npm test
    npm run data

The last command regenerates fixtures.json in this directory. For 365 days, run npm run data -- 365. The fixed test expectations use the default 30 days. There is no login, server or real payment in this exercise.

## What to verify

Each fictional organization has 90 events in November 2026 UTC. Compute, storage and request units cost 25, 10 and 2 paise. On day d, Orchid uses d, 2d and 3d units respectively. Cedar uses twice as much. Orchid spends 51 × 465 = 23,715 paise and Cedar spends 47,430 paise. Limits are illustrative. Identical event IDs in different organizations are intentional.

For API integration, authenticate separately for each tenant. Send only the body as JSON and key as Idempotency-Key. Keep tenant, expectedPaise and limitPaise in the test harness. Do not accept the fixture's outer tenant label from a client.

## Boundaries

src/ledger.ts contains validation, fingerprinting and a single-process test oracle. Its tenant string is for tests only. src/ledger.test.ts tests the oracle including 100 sequential retries. It cannot establish concurrency safety, database isolation or actual rollback. src/data.ts generates the sample data.

src/persistence.ts is a type-checked integration example for one trusted Mongoose connection per tenant and a connected Redis client. It requires a replica set and permission to build indexes. Call openLedger at provisioning time, then use its returned post function only after authorization. The entry doubles as the stored receipt. It updates an INR spend counter and writes an outbox record in the same transaction. No notification worker is included. Handle BUSY with bounded retries and the same key. Treat unresolved database exceptions as unknown outcomes. Never return raw exceptions to clients.

Before deployment, implement authenticated routing, pool lifecycle, API validation, outage handling, replay controls, a real integration suite, UI and deployment checks. The adapter has not been run against live services. No performance claims are made.
