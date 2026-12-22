// Creates load-test riders and approved bike drivers, and writes access tokens for k6.
//
//   DATABASE_URL=… JWT_SECRET=… node load/seed.mjs --riders 2000 --drivers 500 > load/users.json
//
// Tokens are signed with the API's JWT_SECRET (HS256, like the API), so the test skips SMS
// sign-in, which is rate-limited on purpose. Load users have phones 0199…; run again to
// reuse them. Refuses any database that isn't on localhost unless --remote is given:
// never point this at production.
import { createHmac } from 'node:crypto'
import pg from 'pg'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : fallback
}
const RIDERS = Number(arg('riders', 2000))
const DRIVERS = Number(arg('drivers', 500))
const HOURS = Number(arg('hours', 3))
const { DATABASE_URL, JWT_SECRET } = process.env
if (!DATABASE_URL || !JWT_SECRET) throw new Error('Set DATABASE_URL and JWT_SECRET')
const host = new URL(DATABASE_URL).hostname
if (!['localhost', '127.0.0.1', 'postgres'].includes(host) && !process.argv.includes('--remote')) {
  throw new Error(`Refusing to seed load users into ${host}: use a local or staging database`)
}

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
function token(sub, role) {
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role, iat: now, exp: now + HOURS * 3600 })}`
  return `${body}.${createHmac('sha256', JWT_SECRET).update(body).digest('base64url')}`
}
const phone = (kind, i) => `0199${kind}${String(i).padStart(6, '0')}`

const db = new pg.Client({ connectionString: DATABASE_URL })
await db.connect()
async function upsertUsers(kind, role, n) {
  const phones = Array.from({ length: n }, (_, i) => phone(kind, i))
  const { rows } = await db.query(
    `INSERT INTO users (phone, name, role)
     SELECT p, 'Load ' || p, $2::user_role FROM unnest($1::text[]) AS p
     ON CONFLICT (phone) DO UPDATE SET role = EXCLUDED.role
     RETURNING id, phone`,
    [phones, role],
  )
  return rows.sort((a, b) => a.phone.localeCompare(b.phone))
}
const riders = await upsertUsers('0', 'rider', RIDERS)
const drivers = await upsertUsers('1', 'driver', DRIVERS)
const driverIds = drivers.map((d) => d.id)
await db.query(
  `INSERT INTO drivers (user_id, kyc_status) SELECT unnest($1::uuid[]), 'approved'
   ON CONFLICT (user_id) DO UPDATE SET kyc_status = 'approved', gps_hold_since = NULL`,
  [driverIds],
)
await db.query(
  `INSERT INTO vehicles (driver_id, type, plate_number)
   SELECT id, 'bike', 'LOAD-' || right(phone, 6) FROM users WHERE id = ANY($1::uuid[])
   ON CONFLICT DO NOTHING`,
  [driverIds],
)
// Leftovers from an earlier run would block new bookings (one active trip per rider).
await db.query(
  `UPDATE trips SET status = 'cancelled' WHERE status NOT IN ('completed', 'cancelled')
     AND (rider_id = ANY($1::uuid[]) OR driver_id = ANY($2::uuid[]))`,
  [riders.map((r) => r.id), driverIds],
)
await db.end()

process.stdout.write(
  JSON.stringify({
    riders: riders.map((r) => token(r.id, 'rider')),
    drivers: drivers.map((d) => token(d.id, 'driver')),
  }),
)
process.stderr.write(`Seeded ${riders.length} riders and ${drivers.length} drivers\n`)
