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

| Module          | Owns                                                   | Status       |
| --------------- | ------------------------------------------------------ | ------------ |
| `auth`          | OTP sign-in, JWT, the `@Auth()` guard                  | Working      |
| `users`         | Accounts (rider, driver, admin)                        | Working      |
| `trips`         | Trip lifecycle and its state machine; admin trip list  | Working      |
| `location`      | Live driver positions in Redis GEO                     | Working      |
| `dispatch`      | Offering a trip to nearby drivers, withdrawing it      | Working      |
| `realtime`      | Socket.IO: live trip, offer and driver-position events | Working      |
| `places`        | Address search (cached) and saved Home/Work places     | Working      |
| `pricing`       | Fare quotes (pure function, placeholder prices)        | Working      |
| `notifications` | SMS (console in development) and Expo push, bn/en text | SMS dev only |
| `team`          | Admin team: add support agents, change roles           | Working      |
| `audit`         | Append-only log of every admin action                  | Working      |
| `health`        | Liveness and readiness probes                          | Working      |
| `payments`      | Cash, bKash/Nagad, ledger, payouts                     | Planned      |
| `ratings`       | Rider → driver ratings live in `trips` for now         | Basic        |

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
   `GEOSEARCH`) who are **not already on a trip**, ranks them, and offers the trip to up to
   five at once. Each offer is a `trip_offers` row (trip, driver, distance, `expires_at`) plus
   a `trip:offered` socket event and a push. The offer shows the driver's take-home pay
   (fare − commission), a pickup ETA and the payment method, and lasts
   `DISPATCH_OFFER_SECONDS` (15 s). It carries `secondsLeft`, because phone clocks in the
   field are often minutes off.
4. A driver accepts (`POST /trips/:id/accept`) or declines (`POST /trips/:id/reject`).
   Accepting claims the driver's own open, unexpired offer **in the same transaction** as the
   status change, so only a driver who was offered the trip can take it, and the
   `WHERE status = 'requested'` update means exactly one of two racing drivers wins. A unique
   index also stops one driver from holding two active trips. The other open offers become
   `withdrawn` and those drivers get `trip:offer-withdrawn`.
5. When an offer round runs out, a delayed outbox event (`trip.offer_check`) marks unanswered
   offers `expired` and offers the trip to the next drivers. With nobody nearby it looks again
   every 20 s, for up to 10 minutes. Three expired offers in a row take a driver offline:
   `driver:forced-offline`, and their GPS pings are refused (409) until they tap "Go online"
   (`POST /drivers/me/location/online`), so the phone's background GPS can't silently put
   them back. `GET /drivers/me/stats` gives 30-day acceptance and cancellation rates;
   withdrawn offers don't count against the driver.
6. On accept the server makes a random 4-digit **pickup PIN**. Only the rider sees it
   (`trip:pickup-pin` event, `GET /trips/:id/pickup-pin`); the driver must type it to start
   the ride (`POST /trips/:id/start {pin}`, compared in constant time). Five wrong tries lock
   it for 10 minutes. This stops wrong-passenger pickups.
7. From then on the driver's location pings are forwarded to the rider as
   `trip:driver-position`, and every status change reaches both apps as `trip:updated`
   (plus a push to whoever did not make the change). Every move is checked by the state
   machine and recorded in `trip_events`.
8. After completion the rider can rate the driver once (`POST /trips/:id/rating`).

## In-trip chat

- Rider and driver can message each other from the moment a driver accepts until the ride
  ends (`accepted`, `driver_arrived`, `in_progress`). Before and after that, sending gets 409;
  the history stays readable.
- `GET/POST /trips/:id/messages`, `POST /trips/:id/messages/read`. Only the trip's rider and
  its assigned driver get in; anyone else gets 404 (no hint the trip exists). Messages are
  1–500 characters, 20 per minute per user, and `POST` takes an `Idempotency-Key`, so a
  resend on a weak network never doubles a message.
- Saving a message and its `trip.message_sent` outbox event happen in one transaction; the
  relay then sends `trip:message` to both people (the sender's other phones stay in sync) and
  a push to the other person. Opening the chat marks messages read (`trip:messages-read`).
- Quick replies ("আমি পৌঁছে গেছি", "জ্যামে আছি…") are one tap, for drivers on a bike.
- Support can read a trip's chat (`GET /admin/trips/:id/messages`, permission
  `trips.messages`) for complaints and lost items. The panel asks first, and every read is
  written to the audit log as `trip.messages_viewed`.
- **Masked calling is not built yet.** It needs a telephony provider (for example an
  SSL Wireless or Twilio number pool). It will sit behind a port like SMS does, once the
  provider is chosen.

## Safety: SOS, live share link, trusted contacts

- **Trusted contacts** (`/me/trusted-contacts`): up to 5 per rider or driver. They get SMS;
  they don't need the app.
- **Share link** (`POST /trips/:id/share`, `DELETE` to turn every link off): a 256-bit random
  token; only its SHA-256 is stored, so a database leak gives no working links. The page
  (`GET /share/:token`) is plain server HTML that refreshes itself every 15 s, with no
  JavaScript, so it opens on any phone browser. It shows status, the driver's first name,
  vehicle and plate, a map link to the driver's current position and a 999 button, but no
  phone numbers. It works for at most 12 h, and for 1 h after the ride ends.
- **SOS** (`POST /trips/:id/sos`, optional location): allowed during the ride and up to
  30 minutes after drop-off. The alert and its outbox event are saved in one transaction.
  The relay then texts every trusted contact a fresh live link, and retries if the SMS
  gateway fails. A unique index allows one open alert per person per trip, so a panicked
  double tap returns the same alert. The app always offers **999** first.
- **Safety queue** (`/admin/sos`, permission `safety.respond`): every admin page polls open
  alerts every 5 s and shows a red banner, a beep and the count in the tab title. Support sees
  who pressed, both phone numbers, the plate, where SOS was pressed and where the driver is
  now. They then take the alert (the person gets a push) and resolve it with a note. Both
  steps go in the audit log.
- SMS goes through the `SmsSender` port, so it needs the real SMS gateway (step 1c) in
  production.

## Help: complaints and lost items

- Riders and drivers open tickets (`POST /tickets`, Idempotency-Key, 10 a day). A rider can
  report the driver's behaviour and a driver the rider's. Ride problems need a trip of theirs
  from the last 30 days. Each ticket gets a short code to read out on the phone (`CH-1042`).
- Priority is set from the category: safety is **urgent**, lost items are **high**. The queue
  shows unfinished tickets first, then urgent, then high, with the longest waiting first.
- **Lost items** need a finished ride and the item's name. The driver gets a push straight
  away (through the outbox) to keep the item safe. A second report for the same ride is added
  to the open ticket.
- Support (`/admin/tickets`, permission `tickets.handle`) takes a ticket, replies, or adds
  internal notes the user never sees. They change the status: open → in progress → waiting on
  user → resolved → closed (closed is final). A reply from the user moves the ticket back to
  open; one sent after it was resolved reopens it. The user gets a push and a
  `ticket:updated` event. The user sees "Choloo support", never the agent's name.
- In the apps: Help screen, "Report a problem with this ride" in ride history, and a thread
  view.

## Promos, referrals and rider credit

- **Money rule:** the driver's earnings and our commission always come from the **full fare
  F**. A promo discount D is paid by the platform (`platform_promotions`). Rider credit C is
  a liability (`rider_credit`) that only pays for rides: it can't be topped up, withdrawn or
  sent to anyone, so it is not e-money (holding riders' real money would need a Bangladesh
  Bank licence). The rider pays **P = F − D − C**. A database check stops D + C from ever
  exceeding F.
- **Promo codes** (`/admin/promos`, super admin): percent (with a cap) or flat; minimum
  fare, vehicle types, a time window, total and per-rider limits, and first-ride-only.
  `POST /trips/quote` shows the fare and the discount, or why the code doesn't apply.
  Booking **holds** the promo inside the booking transaction, with the promo row locked so
  the last use can't go to two riders. Cancelling releases it; completing redeems it.
  Turning a promo off stops new bookings only.
- **Credit** is applied when the ride ends, in the same transaction as the status change,
  with the rider's row locked, so the driver sees the right cash amount at once and the
  same credit can't pay for two rides. The balance is not stored anywhere: it is the sum of
  the rider's `rider_credit` ledger lines. If promo and credit cover the whole fare, the
  ride is settled as a `credit` payment and the driver collects nothing. Online payments ask
  only for P.
- **Referrals** (`GET /me/wallet`, `POST /me/referral`): every rider has a 7-character code
  (no 0/O/1/I). A new rider can enter a friend's code within 14 days of signing up and
  before their first ride. When that first ride ends, both get `REFERRAL_REWARD_POISHA`
  (৳50). The referrer gets it at most `REFERRAL_MONTHLY_CAP` times a month.
- **Goodwill credit** (`POST /admin/credit`, super admin, Idempotency-Key): written to the
  audit log.
- Ledger shapes (all balanced; the database checks every transaction):
  grant = debit `platform_promotions` / credit `rider_credit`; use at the end of a ride =
  debit `rider_credit` / credit `rider_fares`; settlement = debit cash or provider P,
  `rider_fares` C, `platform_promotions` D / credit `driver_earnings` F − commission,
  `platform_commission` commission.

## Multi-stop and scheduled rides

- **Stops:** up to 3 between pickup and drop-off (`stops` on booking and quote), saved in
  `trip_stops` in visiting order. The fare covers the whole route. During the ride the
  driver marks each stop in order (`POST /trips/:id/stops/:position/arrived`). The driver's
  navigation then goes to the next stop, and the rider sees it live.
- **Booking ahead** (`POST/GET /scheduled-rides`, `DELETE /scheduled-rides/:id`): from 20
  minutes to 7 days ahead, at most 3 upcoming per rider. Times are sent with an offset
  (`…+06:00`); the app always uses Dhaka time, since Bangladesh has no daylight saving.
  - The promo code and payment method are checked at booking time, so problems show up then.
  - A delayed outbox event (`ride.scheduled_due`, due 10 minutes before pickup) turns the
    booking into a normal ride request. The booking is first claimed (`scheduled` →
    `dispatched`), and `trips.scheduled_ride_id` is unique. So an event that runs twice, or
    retries after a crash between the claim and the booking, still makes exactly one trip.
  - If the promo stopped working in the meantime, the ride goes without it and the rider is
    told. If another ride of theirs is still on, the booking is marked `failed` with the
    reason, and the rider gets a push.
  - The fare is calculated at dispatch time; the booking keeps an estimate.

## Driver earnings and payouts

- A driver's **balance** comes straight from the ledger: `driver_earnings` (what Choloo owes
  them) minus `driver_cash_held` (cash they took from riders on Choloo's behalf).
  - Positive: Choloo owes the driver, and they can withdraw.
  - Negative: the driver owes the commission from cash rides.
- `GET /drivers/me/earnings?range=today|week|month` gives, in Dhaka calendar days: rides,
  fares, the driver's share, commission, cash collected, the last 7 days, recent rides, the
  balance, and payouts and deposits.
- **Payout:** the driver asks (`POST /drivers/me/payout-requests`, at least ৳500, at most
  their balance, one open request at a time). Admin (`/admin/payout-requests`, permission
  `payouts.manage`, super admin only) sends the bKash, then records its TrxID.
  - In one transaction this claims the request, locks the driver's row, checks the balance
    again, and posts debit `driver_earnings` / credit `driver_payouts`. The driver gets a
    push.
  - The same money can't be paid twice.
- **Deposit:** a driver who owes commission sends it to Choloo's bKash merchant number.
  Admin records it (`POST /admin/drivers/:id/deposits`, Idempotency-Key): debit
  `provider_clearing` / credit `driver_cash_held`.
- Every payout, rejection and deposit is written to the audit log. Nothing here moves money
  by itself; automatic bKash disbursement can be added later behind the same steps.

## Driver quests (bonuses)

- Admin (`/admin/quests`, permission `quests.manage`, super admin) creates quests such as
  "10 rides between 5 and 9 pm → ৳200". Each has Bangla and English titles, a time window,
  optional vehicle types, a target and a bonus. Turning a quest off stops new rides counting;
  bonuses already earned stay.
- A ride counts when it **completes** inside the window, in the same transaction as the
  status change (`quest_progress` upsert). A ride therefore counts exactly once, and a
  cancelled ride never counts.
- Reaching the target pays the bonus once (`rewarded_at` claim): debit
  `platform_promotions` / credit `driver_earnings`, memo `Quest bonus: …`. A
  `quest.completed` outbox event sends the driver a push.
- Drivers see open quests and ones starting within 7 days, with their progress
  (`GET /drivers/me/quests`), on the home screen. Bonuses show separately in their earnings.

## Demand heatmap

- Ride requests from the last 30 minutes are grouped into ~550 m cells with PostGIS
  (`ST_SnapToGrid`, 0.005°). Each cell's centre is compared with the free drivers near it
  (online and not on a trip). Level 1–3 is based on riders per free driver (≥1.5 busy,
  ≥3 very busy).
- **Privacy:** only cell centres are returned, never pickup points, and cells with a single
  request are left out.
- The whole city is computed **at most once a minute** (Redis `heatmap:v1`, 60 s), however
  many drivers ask. An index on `trips.requested_at` keeps the query cheap.
- Drivers (`GET /drivers/me/heatmap?lat&lng`) get the cells within 6 km, busiest first, on a
  map with coloured circles and a "Go" button. Operations sees the city on the admin
  **Demand** page (`GET /admin/heatmap`).
- The driver app now uses `react-native-maps` like the rider app; set `GOOGLE_MAPS_API_KEY`
  (restricted to `com.choloo.driver`).

## Push notifications: BullMQ queue and worker

- `PushService.notifyUsers` looks up the users' phones and puts the messages on the
  `push` queue (BullMQ on Redis), in batches of 100. The request that caused the push
  never waits for Expo. If Redis is down, it logs and moves on; a push never breaks a ride.
- **`PushWorker`** sends each batch to Expo:
  - **Retries:** 5 tries with exponential backoff from 5 s, only for provider trouble
    (network, 429, 5xx). Other errors fail at once. Jobs that give up stay in BullMQ's
    `failed` set for a week, to look at and retry.
  - **Dead tokens:** a `DeviceNotRegistered` ticket deletes that phone's token right away.
  - **Receipts:** accepted tickets are checked `PUSH_RECEIPT_DELAY_MS` later (15 min) for
    late failures; dead phones found there are removed too.
- **Where it runs:** with `PUSH_WORKER_ENABLED=true` (the default) the worker runs inside
  each API copy, and BullMQ hands each job to one of them. To separate it, run
  `node dist/worker.js` (same image, no HTTP, outbox relay off) and set
  `PUSH_WORKER_ENABLED=false` on the API copies.
- Production runs the worker as its own container (see docs/deployment.md → Background
  worker); Admin → System shows live workers, queue counts, failed jobs and dead outbox
  events, with retry/discard (super admin, audited).
- Settings: `EXPO_PUSH_URL` / `EXPO_RECEIPTS_URL` (tests point these at a fake),
  `EXPO_ACCESS_TOKEN` if Expo enhanced push security is on.

## Realtime and push

- **Sockets.** `RealtimeService` runs Socket.IO on the API's HTTP server at path `/realtime`.
  A socket must present the same JWT as the REST API (`auth: { token }`) and joins a private
  room `user:<id>`. The Redis adapter lets several API instances share rooms. Event names
  and payloads are in `packages/types/src/realtime.ts`.
- **Push.** Apps register their Expo push token with `POST /devices`. `PushService` sends
  through the `PushSender` port (Expo today). A failed push is logged and never fails the
  trip action that caused it. Push needs an EAS project id in the app config; without one
  the apps simply skip registration.
- **Apps never trust sockets alone.** On start-up they call `GET /trips/active` (and drivers
  `GET /trips/offers`) so a missed event cannot leave a screen stale.

## Reliability: outbox and idempotency

- **Transactional outbox.** A trip change and the event describing it are written in one
  database transaction (`outbox_events`). A relay inside every API copy then delivers the
  event: socket updates, push notifications, driver offers, live-location following.
  Copies share the work with `SELECT … FOR UPDATE SKIP LOCKED`. If the process stops
  after the commit, the event waits in the table and the next relay delivers it. Delivery
  is at least once, so handlers are written to be safe to run twice. A failing event is
  retried after 2 s, 4 s, 8 s… (at most 5 min apart); after 10 attempts it stays as a dead
  letter (`attempts >= 10`, `last_error` says why).
- **Idempotency-Key.** `POST /trips` accepts an `Idempotency-Key` header. A retry with the
  same key returns the first answer (marked `Idempotent-Replayed: true`) instead of
  booking twice; the same key with a different body is refused (422). The rider app sends
  one key per booking attempt. Keys are kept for 24 hours.
- **One unfinished trip per rider** is a unique index, so even two requests arriving at
  the same instant can't create two rides.

## Data model notes

- **Money** is always integer poisha. `ledger_entries` is a double-entry ledger: each
  money movement is one `transaction_id` whose debits equal its credits. The database
  checks the balance at commit, and refuses edits or deletes (`ledger_entries` and
  `audit_log` are append-only). Accounts are listed in `packages/types/src/payment.ts`.
- **Drivers:** `drivers` is the profile and holds `kyc_status`
  (`incomplete → pending_review → approved`, or `rejected` / `suspended`); vehicles are in
  `vehicles` (one active per driver); documents in `kyc_documents`. Only an approved
  driver with an active vehicle can go online or accept trips.
- **Ready for the next steps:** `trip_stops` (multi-stop rides), `idempotency_keys`
  (safe retries on weak networks), `outbox_events` (events that can't get lost) and
  `payments` exist as tables. Idempotency keys and the outbox are in use (see above); stops and payments come in later steps.

## Driver verification (KYC)

1. A new number signs in to the driver app and applies (`POST /drivers/me/apply`): the
   account becomes a driver with `kyc_status = incomplete`.
2. The driver saves details and vehicle, then uploads each document **directly to
   private storage** with a 5-minute signed URL (`POST /drivers/me/kyc/upload-url`). The
   URL fixes the file type, exact size and server-side encryption. The API then checks
   the file is really there and belongs to that driver's folder
   (`POST /drivers/me/kyc/documents`). Photos are compressed on the phone for slow networks.
3. `POST /drivers/me/kyc/submit` → `pending_review`. No changes are possible while in review.
4. Support can view applications (documents through 5-minute links); only super admins
   decide: approve, reject with a reason and the documents to redo, suspend (the driver
   leaves the map at once), reinstate. Each decision is audited and reaches the driver
   live and by push, through the outbox.

Storage is behind the `ObjectStorage` interface (S3 or any S3-compatible service;
MinIO locally). In production the API refuses to start without it.

## Payments

- **Cash:** the rider chooses cash when booking; when the trip completes, a `trip.completed`
  outbox event makes the payments module record the payment and post it to the ledger.
- **Online (bKash, card via SSLCommerz):** after the trip, the rider app calls
  `POST /trips/:id/payments` (with an Idempotency-Key) and opens the provider's page.
  Nothing the browser brings back is trusted:
  - **bKash** does not sign its callback, so our server executes the payment itself and
    checks the amount and our invoice number in bKash's answer.
  - **SSLCommerz** messages must pass their `verify_sign` check (MD5 with the store
    password) _and_ the server-to-server Order Validation API, with matching
    `tran_id`, amount and currency.
    If the online payment fails, the driver can record cash instead.
- **One paid payment per trip** is a unique index. Marking a payment paid and posting it to
  the ledger happen in one transaction; a repeated callback changes nothing.
- **Refunds** (super admin, online payments only): a `pending` refund row is reserved while
  the payment is locked (so refunds can't exceed the payment), then the provider is asked,
  then the payment, ledger reversal and audit entry are saved together.
- **Commission** is `PLATFORM_COMMISSION_BPS` (default 20 %, a placeholder). The postings
  are in `apps/api/src/modules/payments/domain/postings.ts`.
- Nagad is listed but refused as "coming soon" until a provider adapter is added.

## Admin roles

Admins have an `admin_role`: `super_admin` or `support`. What each may do is one table,
`ADMIN_PERMISSIONS` in `packages/types/src/admin.ts`, read by both the API (the
`@AdminOnly(permission)` decorator) and the admin panel (to hide what a role can't use).
For admin tokens the guard re-reads the role from the database on every request, so a
removed or demoted team member loses access immediately, not when their token expires.
Nobody can change their own access, so the team can't be locked out by accident. Every
admin change is written to `audit_log` in the same transaction as the change itself.

## Places

`GET /places/search` goes through the `PlacesProvider` port. With `GOOGLE_MAPS_API_KEY` set
it uses Google Places (New) Text Search biased to Dhaka; without a key it falls back to a
small built-in list of Dhaka landmarks. Results are cached in Redis for 24 hours because the
provider charges per request. Saved places (`/places/saved`) hold one Home, one Work and up
to ten others per rider.

## Running it

Production layout, load balancing and scaling are in [deployment.md](deployment.md).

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
- **Fake GPS: refuse what is impossible, flag what is doubtful.** Pings from a mock-location
  app, outside Bangladesh, or faster than 140 km/h (against the last ping and a 1-minute
  anchor, so small hops are caught too) are refused and count as strikes; five in a day keep
  the driver offline until support releases them (Admin → GPS). "Arrived" far from the
  pickup and rides where the phone didn't move are only flagged, because Dhaka's buildings
  make GPS wobble and a wrong block would cost an honest driver a day's income. The service
  area check is a box around Bangladesh, so it catches foreign positions, not border areas.
- **Metrics on a separate port, telemetry opt-in.** `/metrics` never shares the public port,
  so it can't leak through Nginx. Traces and Sentry are off until their variables are set,
  and both are configured to drop personal data (phones, codes, tokens) by default.
- **Circuit breakers per process, not shared.** Each API copy and worker decides on its own
  whether a provider is down; no Redis round trip on every call. A dead provider costs each
  process only a few failed calls before it is skipped. State is published to Redis only for
  the admin page.
- **Monthly partitions for the log tables.** `trip_events` and `audit_log` only ever grow.
  Partitioning by month keeps their indexes small and lets old trip events be dropped a
  month at a time. Their primary keys include `created_at` because PostgreSQL requires the
  partition key in every unique index.
- **Data stays in Bangladesh.** BRTA's ride-sharing guideline requires it, so production
  servers must be hosted in the country.

## What to build next

1. **Sequential offers.** Offer to one driver at a time with a BullMQ delayed job (15 s), then
   widen the radius, instead of offering to five at once.
2. **Routes.** Road distance/ETA from Google Maps or Barikoi, so fares use real road
   distance instead of straight-line distance.
3. **Driver onboarding.** An admin screen to approve drivers and upload profile photos
   (`photo_url`, `vehicle_model`, `vehicle_color` exist but are filled by SQL for now).
4. ~~Refresh tokens~~ Done: 15-minute access tokens and rotating refresh tokens.
5. **Payments** and **ratings** modules.
6. A real SMS provider behind the `SmsSender` interface.
