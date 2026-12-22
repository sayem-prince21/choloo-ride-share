# Choloo Ride Share

A ride-sharing platform for Dhaka: a rider app, a driver app, an admin panel and one backend.
Everything is TypeScript, in one repository.

| Part         | Folder                 | Built with                                    |
| ------------ | ---------------------- | --------------------------------------------- |
| Backend API  | `apps/api`             | NestJS, PostgreSQL + PostGIS (Drizzle), Redis |
| Admin panel  | `apps/admin`           | React, Vite, TanStack Query, Tailwind         |
| Rider app    | `apps/rider`           | React Native, Expo Router                     |
| Driver app   | `apps/driver`          | React Native, Expo Router, background GPS     |
| API contract | `packages/types`       | Shared types and zod schemas                  |
| Mobile core  | `packages/mobile-core` | API client, sign-in, i18n (বাংলা/English), UI |
| TS presets   | `packages/config`      | Shared `tsconfig` files                       |

## Repository layout

```
choloo-ride-share/
├── apps/
│   ├── api/                 NestJS backend (modular monolith)
│   │   ├── drizzle/         SQL migrations (generated, reviewed, committed)
│   │   └── src/
│   │       ├── main.ts      Entry point
│   │       ├── config/      Environment validation
│   │       ├── common/      Cross-cutting helpers (validation pipe, geo maths)
│   │       ├── infrastructure/  Database schema + connection, Redis
│   │       └── modules/     One folder per service: auth, users, trips,
│   │                        dispatch, location, pricing, notifications, …
│   ├── admin/src/
│   │   ├── app/             Router, layout, providers
│   │   ├── features/        auth/, trips/ — each owns its api.ts + screens
│   │   └── shared/          HTTP client, formatting, UI building blocks
│   ├── rider/src/
│   │   ├── app/             Screens, as files (Expo Router)
│   │   ├── features/trip/   Request a ride, follow its status
│   │   └── shared/          This app's API client, session, strings
│   └── driver/src/
│       ├── app/             Screens
│       ├── features/shift/  Go online/offline, background location task
│       └── shared/
├── packages/
│   ├── types/               The contract between backend and apps
│   ├── mobile-core/         Code both mobile apps share
│   └── config/              tsconfig presets
├── infra/docker/            Local PostgreSQL (PostGIS) + Redis
├── docs/                    Architecture and conventions
└── .github/workflows/       CI
```

Read [`docs/architecture.md`](docs/architecture.md) for how the parts fit together and
[`docs/conventions.md`](docs/conventions.md) for the rules that keep the code clean.

## Getting started

You need Node.js 22.12+ (npm comes with it) and Docker.

```bash
npm install
npm run db:up                                  # PostgreSQL + PostGIS and Redis in Docker
cp apps/api/.env.example apps/api/.env      # then set JWT_SECRET
npm run build -w @choloo/types
npm run db:migrate -w @choloo/api        # create the tables
npm run dev                                    # API on :3000, admin on :5173
```

### Try the apps on an Android phone

1. Run the API on your computer as above. Phone and computer on the same Wi-Fi; find the
   computer's address (`ipconfig` / `ip addr`, e.g. `192.168.0.10`).
2. GitHub → Actions → **Android test build** → Run workflow, with
   `http://<that address>:3000/api/v1`. After ~15 minutes the run has two APKs under
   *Artifacts* (rider and driver; "(Test)" apps that install next to store versions).
3. Install them (allow "install unknown apps"). Sign-in codes appear in the API's terminal,
   because development mode prints SMS instead of sending them.
4. To drive: approve the driver's documents in the admin panel (http://localhost:5173).

In development the API does not send real SMS: sign-in codes are printed in the API log.
Address search works without any key (a built-in list of Dhaka places); set
`GOOGLE_MAPS_API_KEY` in `apps/api/.env` for real search.

### Mobile apps

```bash
cp apps/rider/.env.example apps/rider/.env   # set EXPO_PUBLIC_API_URL to your computer's LAN IP
npm run android -w @choloo/rider          # builds a development build onto a phone or emulator
```

The driver app works the same way (`@choloo/driver`). Background location does not run in
Expo Go, so use a development build.

### Make someone an admin or a driver

The first super admin is set by hand. After the person signs in once:

```sql
UPDATE users SET role = 'admin', admin_role = 'super_admin' WHERE phone = '017XXXXXXXX';
```

From then on, super admins add the support team from the **Team** page of the admin panel.
Every change made in the admin panel is kept in the **Audit log**.

Drivers join from the driver app: sign in with a new number, tap "Start as a driver",
fill in details and vehicle, photograph the documents and send them. A super admin
approves them on the **Drivers** page of the admin panel. Document uploads need the
MinIO storage from `npm run db:up` and the `STORAGE_*` values from `apps/api/.env.example`.

For a quick test driver without the app:

```sql
UPDATE users SET role = 'driver', name = 'Karim' WHERE phone = '018XXXXXXXX';
INSERT INTO drivers (user_id, license_number, kyc_status)
  SELECT id, 'DL-123', 'approved' FROM users WHERE phone = '018XXXXXXXX';
INSERT INTO vehicles (driver_id, type, plate_number, model, color)
  SELECT id, 'bike', 'DHAKA-METRO-HA-12-3456', 'Yamaha FZ', 'Black' FROM users WHERE phone = '018XXXXXXXX';
```

Only drivers whose `kyc_status` is `approved` and who have an active vehicle can go online.

## Deploying

See [docs/deployment.md](docs/deployment.md): Nginx in front of several API copies,
with Docker Compose.

## Everyday commands

| Command                              | What it does                                |
| ------------------------------------ | ------------------------------------------- |
| `npm run dev`                        | Run the API and admin panel in watch mode   |
| `npm run start -w @choloo/rider`     | Start Metro for the rider app               |
| `npm run lint`                       | ESLint everywhere                           |
| `npm run typecheck`                  | TypeScript everywhere                       |
| `npm run test`                       | Unit tests (API and admin)                  |
| `npm run build`                      | Production builds                           |
| `npm run format`                     | Prettier                                    |
| `npm run db:generate -w @choloo/api` | Write a migration after editing `schema.ts` |
| `npm run db:migrate -w @choloo/api`  | Apply pending migrations                    |
