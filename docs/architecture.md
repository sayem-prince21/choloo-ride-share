# Architecture

## The big picture

```
 Rider app ─┐
 Driver app ─┼──► API (NestJS, /api/v1) ──► PostgreSQL + PostGIS   (users, trips, history)
 Admin panel ┘                         └──► Redis                  (live driver positions, OTP codes)
```

All three clients talk to one API over HTTPS. The API is a **modular monolith**: one
deployable app whose code is split into modules with hard boundaries. Each module could
become its own service later without rewriting its code.

## Backend modules (`apps/api/src/modules`)

| Module          | Owns                                                  | Status          |
| --------------- | ----------------------------------------------------- | --------------- |
| `auth`          | OTP sign-in, JWT, the `@Auth()` guard                 | Working         |
| `users`         | Accounts (rider, driver, admin)                       | Working         |
| `trips`         | Trip lifecycle and its state machine; admin trip list | Working         |
| `location`      | Live driver positions in Redis GEO                    | Working         |
| `dispatch`      | Choosing which drivers get a trip offer               | Candidates only |
| `pricing`       | Fare quotes (pure function, placeholder prices)       | Working         |
| `notifications` | SMS (console in development), later push              | Dev only        |
| `health`        | Liveness and readiness probes                         | Working         |
| `payments`      | Cash, bKash/Nagad, ledger, payouts                    | Planned         |
| `ratings`       | Ratings and complaints                                | Planned         |

Inside a module:

```
modules/trips/
├── domain/                 Pure business rules. No NestJS, no database. Unit-tested.
│   └── trip-state-machine.ts
├── trips.controller.ts     HTTP: routes, auth, input validation. No business logic.
├── trips.service.ts        Use cases: loads data, applies domain rules, saves.
├── trips.mapper.ts         Database row → API shape.
└── trips.module.ts         What the module provides and what it needs.
```

## How a trip flows

1. The rider app sends `POST /trips` with pickup, drop-off and vehicle type.
2. `TripsService` refuses if the rider already has an active trip, quotes the fare through
   `PricingService`, and saves the trip plus a `trip_events` row in one transaction.
3. `DispatchService` asks `LocationService` for online drivers within 3 km (Redis
   `GEOSEARCH`) and ranks them.
4. A driver calls `POST /trips/:id/accept`. The update only succeeds
   `WHERE status = 'requested'`, so when two drivers accept at once exactly one wins and the
   other gets `409 Conflict`.
5. The driver moves the trip through `driver_arrived → in_progress → completed`. Every move is
   checked by the state machine and recorded in `trip_events`.

## Decisions and why

- **One monorepo, one language.** The apps and the API share `@choloo/types`. Renaming a field
  breaks the build everywhere it is used, instead of breaking a phone in production.
- **Modular monolith first.** One person cannot run eight microservices. Module boundaries
  keep the option open: Location and Dispatch will be the first to split out, because they get
  the most traffic.
- **Drizzle instead of Prisma.** Plain TypeScript with no binary engine, SQL-like queries, and
  native PostGIS geometry columns.
- **Live locations in Redis, not PostgreSQL.** A ping every 4 seconds from every driver would
  swamp the database, and an old position is worthless.
- **Money in integer poisha.** Floating-point taka cannot add up exactly.
- **Data stays in Bangladesh.** BRTA's ride-sharing guideline requires it, so production
  servers must be hosted in the country.

## What to build next

1. **Trip offers.** Store an offer per candidate, push it to the driver, and use a BullMQ
   delayed job to move to the next driver after 15 seconds.
2. **Realtime.** A Socket.IO gateway (with the Redis adapter) to replace the 5-second polling
   in the rider app and to receive driver locations.
3. **Places and routes.** Place search and road distance/ETA from Google Maps or Barikoi, so
   fares use real road distance instead of straight-line distance.
4. **Refresh tokens** so access tokens can be short-lived.
5. **Payments** and **ratings** modules.
6. A real SMS provider behind the `SmsSender` interface.
