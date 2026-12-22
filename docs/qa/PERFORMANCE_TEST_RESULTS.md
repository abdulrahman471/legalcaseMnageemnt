# LEXFLOW — Performance test results (QA round 6, 2026-12-22)

## Conditions (read these before reading the numbers)

- **Machine:** the developer's Windows 11 workstation, with PostgreSQL 17 in Docker Desktop on the same machine.
- **API:** one Node 24 process run through `tsx` (development runtime, not the compiled production build), `LOG_LEVEL=warn`, port 4100.
- **Rate limit:** raised for the measuring process only (`RATE_LIMIT_API_MAX=1000000`) so the limiter does not throttle the load generator.
- **Data:** `lexflow_preview`, one synthetic firm created through the public API: 200 clients, **2,000 matters**, 1,000 tasks, 1,000 hearings. Seeding took 278 s with 0 failed creates.
- **Load:** a Node `fetch` script, the firm owner's token, one warm-up request, then N requests per endpoint at fixed concurrency. Latency is client-side wall time.

These figures describe this setup only. They are not production capacity numbers.

## Results

| Endpoint | p50 (c=1, N=60) | p95 (c=1) | p50 (c=10, N=300) | p95 (c=10) | p99 (c=10) | max (c=10) | Errors |
|---|---|---|---|---|---|---|---|
| `GET /cases` page 1 (25) | 203 ms | 255 | 411 | 572 | 2,685 | 2,876 | 0 |
| `GET /cases` page 60 (25) | 181 | 237 | 520 | 1,004 | 5,388 | 5,631 | 0 |
| `GET /cases?search=` | 225 | 295 | 703 | 1,083 | 1,214 | 3,647 | 0 |
| `GET /clients` (25) | 164 | 272 | 368 | 464 | 501 | 519 | 0 |
| `GET /search?q=` | 198 | 271 | 541 | 775 | 915 | 929 | 0 |
| `GET /dashboard` | 317 | 425 | 916 | 1,300 | 1,613 | 1,723 | 0 |
| `GET /insights` | 335 | 427 | 1,060 | 1,694 | 1,976 | 2,080 | 0 |
| `GET /hearings` (25) | 161 | 348 | 371 | 485 | 544 | 623 | 0 |
| `GET /tasks` (25) | 47 | 252 | 92 | 470 | 541 | 549 | 0 |
| `GET /obligations/summary` | 29 | 39 | 66 | 75 | 76 | 77 | 0 |

## Reading

- One request at a time, every list answers in about 0.15–0.35 s on 2,000 matters. Deep pages (page 60) are no slower than page 1.
- At 10 concurrent requests the median roughly doubles and `/cases` has multi-second p99 outliers. That points to queuing in a single process, not to slow queries, but it has **not been profiled yet** (QA6-03).
- No request failed in 3,600 measured calls.

## Next

1. Repeat with the compiled build (`dist/`) and two API instances.
2. `EXPLAIN ANALYZE` the `/cases` list and count queries.
3. Check the Prisma pool size against concurrency.
4. Test larger firms (20k matters) and document-heavy matters.
