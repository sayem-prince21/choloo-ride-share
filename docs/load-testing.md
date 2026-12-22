# Load testing (k6)

`load/k6/rush-hour.js` simulates Dhaka's evening rush. Per second at the `rush` profile:

| Traffic                                   | Rate  | What it exercises                              |
| ----------------------------------------- | ----- | ---------------------------------------------- |
| Driver GPS pings (500 drivers, every 4 s) | 125/s | location, fake-GPS checks, Redis GEO, realtime |
| Fare quotes                               | 20/s  | pricing, promo and credit lookups              |
| Bookings, each cancelled 2–4 s later      | 5/s   | dispatch, offers, outbox, push queue           |
| Ride history                              | 15/s  | read path (replica when set up)                |
| Address search                            | 10/s  | cache and places providers                     |

`smoke` is a 1-minute run at about 8% of that; `peak` is double. The run fails (non-zero exit)
when a threshold breaks: over 1% failed requests, or p95 above 150 ms for pings, 300 ms for
quotes, history and search, 500 ms for booking and cancelling.

Driver positions drift at about 29 km/h around seven hot spots, so the fake-GPS speed check
treats them as normal driving.

## Run it on GitHub (no setup)

Actions → **Load test** → Run workflow, pick a profile. It starts two API copies and the
worker on one runner and writes the results table to the run's summary. Those numbers are a
floor for one small machine, not production capacity.

## Run it against your own servers

1. Use a **staging** database, never production: the seed script creates load users
   (phones `0199…`) and refuses non-local databases unless given `--remote`.
2. `DATABASE_URL=… JWT_SECRET=<the API's secret> node load/seed.mjs --riders 3000 --drivers 1000 > load/users.json`
3. `k6 run -e PROFILE=rush -e BASE_URLS=https://staging.example/api/v1 load/k6/rush-hour.js`

Through Nginx, all traffic comes from one IP, so the per-IP limit (30 requests/s) answers 429.
Run k6 from several machines, or raise `limit_req` on staging for the test.

While it runs, watch Prometheus (see deployment.md, "Monitoring"): request time by route,
outbox age, push queue and memory show where the limit is.

## Results (GitHub runner, 4 vCPU, 2 API copies + worker, Dec 2026)

| Profile   | Requests/s | Failed | ping p95 | quote p95 | book p95 / p99 | history p95 |
| --------- | ---------- | ------ | -------- | --------- | -------------- | ----------- |
| rush      | 178        | 0%     | 4 ms     | 3 ms      | 12 / 20 ms     | 3 ms        |
| peak (2×) | 357        | 0%     | 3 ms     | 2 ms      | 29 / 172 ms    | 3 ms        |

All thresholds passed. Booking is the first path whose tail grows (dispatch, offers and the
outbox share one transaction per ride), so watch `book` p99 first when traffic grows.

Two problems this test found and fixed:

- The k6 script read the token file through one SharedArray element, which copies the
  whole file on every access; at rush load that starved the runner's CPU (p95 1.3 s).
- Node closed idle connections after 5 s while Nginx and k6 reused them for longer, so some
  requests failed with EOF. The API now keeps them 65 s (longer than Nginx's).
