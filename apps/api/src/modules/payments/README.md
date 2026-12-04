# Payments module (planned)

Not built yet. This folder marks its place so the module layout matches
`docs/architecture.md`.

What it will own:

- Cash payments recorded at trip completion (first version).
- bKash and Nagad, or both through SSLCommerz.
- A double-entry ledger: every taka moves from one account to another, so totals always balance.
- Driver payouts and the platform commission.

Rules to keep from day one:

- Amounts are integer poisha (`Poisha` in `@choloo/types`), never floating-point taka.
- Every charge request carries an idempotency key, so a network retry can never charge twice.
- It reacts to `trip_events` (a trip reaching `completed`) instead of being called by the trips module.
