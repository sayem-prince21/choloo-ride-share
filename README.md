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

You need Node.js 22.12+ (24 recommended, see `.nvmrc`), pnpm 10, and Docker.

```bash
pnpm install
pnpm db:up                                  # PostgreSQL + PostGIS and Redis in Docker
cp apps/api/.env.example apps/api/.env      # then set JWT_SECRET
pnpm --filter @choloo/types build
pnpm --filter @choloo/api db:migrate        # create the tables
pnpm dev                                    # API on :3000, admin on :5173
```

In development the API does not send real SMS: sign-in codes are printed in the API log.
Address search works without any key (a built-in list of Dhaka places); set
`GOOGLE_MAPS_API_KEY` in `apps/api/.env` for real search.

### Mobile apps

```bash
cp apps/rider/.env.example apps/rider/.env   # set EXPO_PUBLIC_API_URL to your computer's LAN IP
pnpm --filter @choloo/rider android          # builds a development build onto a phone or emulator
```

The driver app works the same way (`@choloo/driver`). Background location does not run in
Expo Go, so use a development build.

### Make someone an admin or a driver

There is no admin UI for this yet. After the person signs in once:

```sql
UPDATE users SET role = 'admin' WHERE phone = '017XXXXXXXX';
```

Drivers also need a row in `drivers` with `approved_at` set. Fill `vehicle_model`,
`vehicle_color` and `photo_url` too: riders see them on the driver card.

## Everyday commands

| Command                                 | What it does                                |
| --------------------------------------- | ------------------------------------------- |
| `pnpm dev`                              | Run the API and admin panel in watch mode   |
| `pnpm --filter @choloo/rider start`     | Start Metro for the rider app               |
| `pnpm lint`                             | ESLint everywhere                           |
| `pnpm typecheck`                        | TypeScript everywhere                       |
| `pnpm test`                             | Unit tests (API and admin)                  |
| `pnpm build`                            | Production builds                           |
| `pnpm format`                           | Prettier                                    |
| `pnpm --filter @choloo/api db:generate` | Write a migration after editing `schema.ts` |
| `pnpm --filter @choloo/api db:migrate`  | Apply pending migrations                    |
