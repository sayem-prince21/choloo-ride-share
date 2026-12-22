# Deployment

How Choloo runs in production, and how to grow it. The short version: one Nginx in front
of several identical copies of the API, with PostgreSQL and Redis on a private network.

```
phones / admin browser
        │  HTTPS
        ▼
Cloudflare (or the cloud's load balancer): TLS, DDoS protection, WAF
        │
        ▼
Nginx (infra/nginx): rate limits, spreads traffic, serves the admin panel
        │
   ┌────┼────┐
   ▼    ▼    ▼
 api-1 api-2 api-3        identical, stateless copies (apps/api)
   │    │    │
   └────┼────┘   private network, no public ports
   ▼         ▼
PostgreSQL   Redis        data, live driver positions, rate-limit counters,
                          and messages between the API copies
```

## Why the copies can be identical

- The API keeps nothing in its own memory. Sessions are tokens; trips, users and ratings
  are in PostgreSQL; live positions, OTP codes and rate-limit counters are in Redis. Any
  copy can answer any request.
- Live connections (Socket.IO) use WebSocket only, so a connection stays on one copy
  without sticky sessions. When copy 1 needs to tell a driver connected to copy 2 about a
  new ride, the message goes through Redis (the Socket.IO Redis adapter).
- Rate limits count in Redis, so three copies don't triple the limits.

This is tested: three copies behind Nginx, a rider connected to one copy and a driver to
another, the whole ride flow, and one copy killed mid-way.

## First deploy

On a Linux server with Docker:

```bash
git clone https://github.com/sayem-prince21/choloo-ride-share.git && cd choloo-ride-share
cp infra/deploy/env.production.example infra/deploy/.env.production
# Fill in every secret: openssl rand -hex 32
docker compose -f infra/deploy/docker-compose.prod.yml \
  --env-file infra/deploy/.env.production up -d --build
```

The `migrate` service applies database migrations once, then the three API copies start.
Only Nginx publishes a port (80). Put HTTPS in front of it: Cloudflare (proxied DNS,
"Full (strict)" mode with an origin certificate on Nginx) or the cloud provider's load
balancer. When Cloudflare sits in front of Nginx, set Nginx's `real_ip` module to
Cloudflare's published IP ranges so rate limits see the rider's IP, not Cloudflare's.

Make the first super admin as in the README, from inside the database container:

```bash
docker compose -f infra/deploy/docker-compose.prod.yml exec postgres \
  psql -U choloo -c "UPDATE users SET role='admin', admin_role='super_admin' WHERE phone='017XXXXXXXX';"
```

## Before the first real launch

- **SMS.** In production the API refuses to start until a real SMS provider is plugged
  in behind the `SmsSender` interface (`apps/api/src/modules/notifications`). This is on
  purpose: without it nobody could sign in.
- **Hosting in Bangladesh.** BRTA's ride-sharing guideline requires passenger data to stay
  in the country. Choose the data centre with that in mind.
- **Backups.** Set up the `backup` service (encrypted, every 6 hours, off the server) and
  do one restore drill before launch: [runbook.md](runbook.md).
- **Deploys.** After the first deploy, CI builds, rehearses and (once turned on, with
  approval) deploys every change on `main`: [runbook.md](runbook.md).
- **Monitoring.** At least: CPU and memory per container, request time and error rate
  from the Nginx log, and an alert when `/api/v1/health/ready` fails.

## Database migrations after launch

Several API copies run at once and a deploy replaces them one by one, so for a few
minutes the old and the new code share one database. Every migration must work with
both. Change the schema in two deploys ("expand, then contract"):

1. **Expand:** add the new table or nullable column and copy data into it. The new code
   reads and writes the new place; the old code keeps working because nothing it uses
   has gone.
2. **Contract:** in a later deploy, once no old copy is running, drop what is no longer
   used.

Also: create indexes on big tables with `CREATE INDEX CONCURRENTLY` (in a custom
migration, outside a transaction); add `NOT NULL` only after back-filling; never rename a
column in one step. Migration 0005 moved driver vehicles to their own table and dropped
the old columns in one go. That is fine only because Choloo has not launched yet.

## Background worker

- The `worker` container runs the same image as the API with `node dist/worker.js`. It
  serves no HTTP, has no ports, and sends the queued push notifications. The API copies run
  with `PUSH_WORKER_ENABLED=false`, so pushes never compete with requests for CPU.
- It sits on the `data` network (Postgres, Redis) and on `edge`, because it must reach Expo
  on the internet.
- More throughput: copy the `worker` service as `worker-2`. BullMQ hands each job to one
  worker.
- **Is it alive?** Each worker writes a heartbeat to Redis every 20 s. Admin → **System**
  lists live workers; if none are there, pushes are waiting in the queue, not lost.
- **Stuck or failed work** (Admin → System, super admin):
  - Failed push jobs: those that gave up after 5 tries, or that Expo refused outright. Fix
    the cause, then **Retry** or **Discard**.
  - Dead outbox events: those that failed 10 times. **Retry** gives them a fresh set of
    tries.
  - Every action is in the audit log.

## Read replica

- `postgres-replica` follows the primary by streaming replication. On first start it copies
  the primary with `pg_basebackup` as the `replicator` role (`REPLICATION_PASSWORD`), then
  keeps up continuously. Give it its own disk, or better its own server, in real production.
- **What reads from it:** only data that may be a few seconds old: ride history, the admin
  trip list, the audit log, the support ticket queue, driver earnings reports and the demand
  heatmap. Everything else, including any read right after a write in the same flow (active
  trip, payments, balances before a payout), uses the primary.
- **Lag and outages:** every API copy checks the replica every 5 s. While it is further
  behind than `REPLICA_MAX_LAG_SECONDS` (10 s), or unreachable, reads go to the primary.
  They switch back by themselves once it catches up. Lag is measured from WAL positions, so
  a quiet primary doesn't count as lag. Admin → System shows whether the replica is in use
  and its lag.
- **A database created before this change** didn't run the init script. Run once:
  ```sql
  CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD '<REPLICATION_PASSWORD>';
  ```
  and add `host replication replicator samenet scram-sha-256` to the primary's
  `pg_hba.conf`, then `SELECT pg_reload_conf();`.
- Without `DATABASE_REPLICA_URL` the API simply reads everything from the primary.

## Outside services: circuit breakers and failover

Every call to an outside service goes through a circuit breaker. After
`BREAKER_FAILURE_THRESHOLD` (5) failures in a row the service is skipped for
`BREAKER_OPEN_SECONDS` (30 s); then a single trial call decides whether it is back.
Each API copy and worker keeps its own breakers; Admin → System → Outside services shows them
all together.

| Service            | When it is down                                                                                                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Address search     | Google → Barikoi (`BARIKOI_API_KEY`) → a built-in list of Dhaka landmarks. Backup answers are cached 10 min instead of 24 h. "Nothing found" is not an outage and does not fail over.                 |
| SMS                | Gateways are tried in order (main, then backup). If none works, sign-in answers 503 "try again in a minute" and the cooldown is lifted so the rider can retry. Real gateways come with step 1c.       |
| bKash / SSLCommerz | Starting a payment answers 503 at once ("try later or pay cash") without calling the gateway. Confirming a payment the rider already made is never blocked by the breaker. Cash rides are unaffected. |
| Expo push          | Jobs wait in the queue until Expo may be back, without using up their tries, so an outage of any length loses no pushes.                                                                              |
| Read replica       | A read that hits a replica that just went down is answered by the primary, and the replica is taken out of use at once.                                                                               |

## Monitoring

- **Metrics (Prometheus).** Every API copy and the worker serve `/metrics` on port 9464,
  on the private network only (Nginx never routes it). The `prometheus` service scrapes them
  every 15 s and keeps 30 days. Open it through an SSH tunnel:
  `ssh -L 9090:localhost:9090 <server>`, then http://localhost:9090.
  - What is measured: request time by route and status, rides booked and status changes,
    open SOS alerts, outbox backlog and dead letters, push queue, which outside services
    are being skipped, replica health and lag, socket connections, memory/CPU/event loop.
  - Alert rules (`infra/deploy/prometheus/alerts.yml`) include: an API copy down, over 2%
    5xx, slow API, **an SOS open for 2 minutes**, a stuck outbox, a provider failing for
    5 minutes, no ride completed for 30 minutes in the daytime. They show under Alerts in
    Prometheus; to be called or messaged, add Alertmanager with your own receiver
    (email, Telegram, Slack).
- **Traces (OpenTelemetry).** Set `OTEL_EXPORTER_OTLP_ENDPOINT` (and
  `OTEL_EXPORTER_OTLP_HEADERS` if the backend needs a key) to send traces: each request
  with its database and Redis calls, and each outbox event and push job. Log lines carry
  `trace_id`, so a log leads to its trace. Phone numbers, codes and SQL values are not
  recorded (Redis keys are cut to their family, e.g. `otp:…`). Sample in production
  (`OTEL_TRACES_SAMPLER=parentbased_traceidratio`, `OTEL_TRACES_SAMPLER_ARG=0.1`).
- **Errors (Sentry).** Set `SENTRY_DSN` to receive crashes, unexpected 500s, outbox events
  that gave up and push jobs that gave up, with route and ids. Request bodies, headers,
  cookies, query strings and users are never sent. 4xx and the deliberate 503s during a
  provider outage are not reported.
- Telemetry is loaded before the app (`node --import ./dist/telemetry.js`); the Dockerfile
  and the worker command already do this. With none of the variables set it does nothing.

## Monthly partitions

- `trip_events` and `audit_log` grow fastest, so since migration 0020 each is split into one
  partition per month (`trip_events_y2027m01`, …) plus a `_default` catch-all. Queries by
  date only touch the months they need, and old data can be removed a month at a time with
  no slow `DELETE` and no table bloat.
- **Upkeep:** the worker runs `ensure_monthly_partitions` at start and daily at 03:15 Dhaka
  time, keeping 3 months ready ahead. It is safe with several workers (advisory lock).
- **Retention:** `TRIP_EVENTS_RETENTION_MONTHS` (default 0 = keep everything) drops whole
  months of `trip_events` older than that. The audit log is never dropped; archive it with
  backups before removing anything by hand.
- **Admin → System → Log partitions** turns red when fewer than 1 month is ready ahead or rows
  landed in `_default` (the worker was down for months). To fix the second case, move those
  rows out by hand (`DETACH` the default, create the month, re-insert, re-attach); the
  maintenance job skips such months with a notice instead of failing.
- **Migration 0020 on a big database** copies both tables in one transaction and locks them
  while it runs. Run it in a quiet hour after a backup.

## Adding capacity

- **More API copies on the same server:** add `api-4: *api` to the compose file and a
  `server api-4:3000 …;` line to `infra/nginx/nginx.conf`.
- **More servers:** run the API copies on several machines and point Nginx (or the cloud
  load balancer) at all of them. PostgreSQL and Redis move to managed services or their
  own servers.
- **Splitting services:** when one part dominates the load (location pings and dispatch
  will be first), run that module as its own deployment. The code is already a separate
  module; see `docs/architecture.md`.

## Security in place

- Access tokens last 15 minutes; refresh tokens rotate on every use, and a reused one
  signs that device out. Admin refresh tokens last 12 hours.
- Sign-in is rate limited twice: by Nginx per IP, and by the API per IP and per phone
  number (in Redis, shared by all copies). The client IP comes from Nginx only; a faked
  `X-Forwarded-For` header is ignored.
- The API refuses to start without `DATABASE_URL`, `REDIS_URL` and `JWT_SECRET`.
- Containers run as a non-root user with a read-only filesystem; PostgreSQL and Redis
  are reachable only from the private network, and Redis needs a password.
- Admin roles are checked against the database on every admin request, and every admin
  action is in the audit log.
