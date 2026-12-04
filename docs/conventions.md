# Conventions

Rules that keep the code easy to read and safe to change. CI enforces the ones a tool can check.

## Structure

- **Group by feature, not by file type.** `features/trips/` holds the trip screens, their API
  calls and their components together. There is no global `components/` or `services/` dump.
- **Dependencies point one way.** `app → features → shared`. Code in `shared/` never imports
  from `features/`. When shared code needs something from a feature, the app wires it in at
  startup (see `configureHttp` in the admin app).
- **Modules talk through exported services, not each other's tables.** `trips` may call
  `PricingService`; it may not query a table that belongs to another module's job.
- **Business rules live in `domain/` and are pure functions.** No database, no HTTP, no
  framework. That makes them trivial to unit-test. See `fare-calculator.ts`.
- **Controllers stay thin.** Route, auth, validation, call the service. Nothing else.
- **Code shared by both mobile apps goes in `packages/mobile-core`.** Never copy it.

## The API contract

- Request and response shapes are defined once, in `packages/types`, as zod schemas and types.
- The API validates input with those schemas (`ZodValidationPipe`); the apps validate forms
  with the same schemas. Never write the same rule twice.

## Data

- Money is an integer number of poisha (`Poisha`). Format it only at the edge (`formatTaka`).
- Times are stored as `timestamptz` and sent as ISO 8601 strings. Show them in `Asia/Dhaka`.
- Coordinates are `{ lat, lng }`. PostGIS points are `{ x: lng, y: lat }`, so convert in mappers.
- Every schema change is a migration: edit `schema.ts`, run `db:generate`, read the SQL, commit it.

## Security

- Secrets live in `.env` files, which git ignores. Only `.env.example` is committed.
- Values starting with `EXPO_PUBLIC_` end up inside the app, so they must never be secrets.
- A protected route uses `@Auth()` or `@Auth('role')`. A route without it is public, on purpose.
- When a user may not see something, answer `404 Not Found`, not `403`, so ids cannot be probed.

## Naming and style

- Files: `kebab-case.ts` for modules and helpers, `PascalCase.tsx` for React components.
  NestJS files keep its own pattern: `trips.service.ts`, `trips.controller.ts`.
- Names say what something is (`quotedFarePoisha`, `findNearbyDrivers`), not how it is made.
- Comments explain **why**. If a comment explains **what**, rename things until it is not needed.
- Prettier formats, ESLint checks. Do not argue with either in review.

## Language

- Code, comments and docs: English.
- Everything a rider or driver reads: Bangla first, English second, through i18n keys.
  Never put user-facing text directly in a component.

## Tests

- Every `domain/` function has a `*.spec.ts` next to it.
- A bug fix comes with a test that fails without the fix.

## Git

- Branch from `main`, open a pull request, merge when CI is green.
- Commit messages: `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:` + what changed.
