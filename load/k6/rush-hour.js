// Evening rush hour in Dhaka, scaled by env vars. Run (after load/seed.mjs):
//
//   k6 run -e BASE_URLS=http://localhost:8080/api/v1 -e PROFILE=rush load/k6/rush-hour.js
//
// PROFILE: smoke (1 min, tiny), rush (default) or peak (2x rush). BASE_URLS may list several
// API copies, comma-separated, when there is no load balancer in front.
//
// Traffic mix, per second at "rush" (500 online drivers, riders spread over 2000 accounts):
//   125 driver GPS pings (every 4 s each)      - the hottest path
//    20 fare quotes  (riders comparing)         - pricing + promo/credit lookups
//     5 bookings, each cancelled 2-4 s later  - dispatch, offers, outbox, realtime
//    15 ride-history views                     - read replica path
//    10 address searches                       - cache + places provider
import exec from 'k6/execution'
import http from 'k6/http'
import { check, sleep } from 'k6'
import { SharedArray } from 'k6/data'
import { Counter, Trend } from 'k6/metrics'

const USERS_FILE = __ENV.USERS_FILE || '../users.json'
// One SharedArray per list: k6 hands each VU a copy of the element it reads, so the lists
// must be the arrays themselves (reading users[0].riders would copy the whole file each time).
const riderTokens = new SharedArray('riders', () => JSON.parse(open(USERS_FILE)).riders)
const driverTokens = new SharedArray('drivers', () => JSON.parse(open(USERS_FILE)).drivers)
const BASES = (__ENV.BASE_URLS || 'http://localhost:8080/api/v1').split(',')

const PROFILES = {
  smoke: { scale: 0.08, duration: '1m' },
  rush: { scale: 1, duration: '5m' },
  peak: { scale: 2, duration: '5m' },
}
const profile = PROFILES[__ENV.PROFILE || 'rush']
const rate = (perSecond) => Math.max(1, Math.round(perSecond * profile.scale))
const scenario = (exec, perSecond, vus) => ({
  executor: 'constant-arrival-rate',
  exec,
  rate: rate(perSecond),
  timeUnit: '1s',
  duration: profile.duration,
  preAllocatedVUs: Math.max(5, Math.round(vus * profile.scale)),
  maxVUs: Math.max(20, Math.round(vus * 4 * profile.scale)),
})

export const options = {
  scenarios: {
    pings: scenario('driverPing', 125, 40),
    quotes: scenario('quote', 20, 20),
    bookings: scenario('bookAndCancel', 5, 30),
    history: scenario('history', 15, 10),
    places: scenario('placeSearch', 10, 10),
  },
  // Pass/fail for the run: k6 exits non-zero when one is broken.
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:ping}': ['p(95)<150', 'p(99)<400'],
    'http_req_duration{name:quote}': ['p(95)<300'],
    'http_req_duration{name:book}': ['p(95)<500'],
    'http_req_duration{name:cancel}': ['p(95)<500'],
    'http_req_duration{name:history}': ['p(95)<300'],
    'http_req_duration{name:places}': ['p(95)<300'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
}

const forcedOffline = new Counter('drivers_taken_offline')
const bookToCancel = new Trend('book_to_cancel_ms', true)

// Dhaka hot spots where demand and drivers cluster.
const SPOTS = [
  [23.7806, 90.4163], // Gulshan 1
  [23.7465, 90.376], // Dhanmondi 27
  [23.7509, 90.3935], // Kawran Bazar
  [23.8103, 90.4125], // Banani / Mohakhali
  [23.8759, 90.3795], // Uttara
  [23.7337, 90.4148], // Motijheel
  [23.8223, 90.3654], // Mirpur 10
]
const base = (i) => BASES[i % BASES.length]
const json = (token, name, extra = {}) => ({
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...extra },
  tags: { name },
})

/**
 * Where driver i is at time t: drifting slowly (8 m/s ≈ 29 km/h) around a hot spot, so the
 * fake-GPS speed check sees normal driving and never refuses these pings.
 */
function driverPosition(i, seconds) {
  const [lat, lng] = SPOTS[i % SPOTS.length]
  const angle = (i * 137.5 * Math.PI) / 180
  const meters = (seconds * 8) % 4000 // bounce within a 4 km stretch
  const along = meters < 2000 ? meters : 4000 - meters
  return {
    lat: lat + (Math.cos(angle) * along) / 111_000 + ((i % 13) - 6) * 0.0008,
    lng: lng + (Math.sin(angle) * along) / 102_000 + ((i % 7) - 3) * 0.0008,
    accuracy: 8,
  }
}

function randomPlace() {
  const [lat, lng] = SPOTS[Math.floor(Math.random() * SPOTS.length)]
  return {
    address: 'Load test',
    lat: lat + (Math.random() - 0.5) * 0.01,
    lng: lng + (Math.random() - 0.5) * 0.01,
  }
}
function rideBody() {
  const pickup = randomPlace()
  let dropoff = randomPlace()
  while (Math.abs(dropoff.lat - pickup.lat) + Math.abs(dropoff.lng - pickup.lng) < 0.01) {
    dropoff = randomPlace()
  }
  return { pickup, dropoff, vehicleType: 'bike', paymentMethod: 'cash' }
}

export function driverPing() {
  const i = exec.scenario.iterationInTest % driverTokens.length
  const token = driverTokens[i]
  const seconds = (Date.now() - exec.scenario.startTime) / 1000
  const res = http.put(
    `${base(i)}/drivers/me/location`,
    JSON.stringify(driverPosition(i, seconds)),
    Object.assign(json(token, 'ping'), { responseCallback: http.expectedStatuses(204, 409) }),
  )
  if (res.status === 409) {
    // Taken offline for missed offers: tap "Go online" like the app does.
    forcedOffline.add(1)
    http.post(`${base(i)}/drivers/me/location/online`, null, json(token, 'online'))
  }
  check(res, { 'ping accepted': (r) => r.status === 204 || r.status === 409 })
}

export function quote() {
  const i = Math.floor(Math.random() * riderTokens.length)
  const res = http.post(
    `${base(i)}/trips/quote`,
    JSON.stringify(rideBody()),
    json(riderTokens[i], 'quote'),
  )
  check(res, { 'quote 200': (r) => r.status === 200 && r.json('fare.total') > 0 })
}

export function bookAndCancel() {
  // Each booking uses its own rider in turn, so one rider never has two rides at once.
  const i = exec.scenario.iterationInTest % riderTokens.length
  const token = riderTokens[i]
  const started = Date.now()
  const booked = http.post(
    `${base(i)}/trips`,
    JSON.stringify(rideBody()),
    json(token, 'book', { 'idempotency-key': `load-${exec.scenario.iterationInTest}-${started}` }),
  )
  if (!check(booked, { 'booked 201': (r) => r.status === 201 })) return
  sleep(2 + Math.random() * 2) // the rider watches "finding a driver", then gives up
  const cancelled = http.post(
    `${base(i)}/trips/${booked.json('id')}/cancel`,
    null,
    json(token, 'cancel'),
  )
  check(cancelled, { 'cancelled 201': (r) => r.status === 201 })
  bookToCancel.add(Date.now() - started)
}

export function history() {
  const i = Math.floor(Math.random() * riderTokens.length)
  const res = http.get(`${base(i)}/trips/me`, json(riderTokens[i], 'history'))
  check(res, { 'history 200': (r) => r.status === 200 })
}

const QUERIES = [
  'gulshan',
  'dhanmondi',
  'banani',
  'uttara',
  'mirpur',
  'motijheel',
  'farmgate',
  'airport',
]
export function placeSearch() {
  const i = Math.floor(Math.random() * riderTokens.length)
  const q = QUERIES[Math.floor(Math.random() * QUERIES.length)]
  const res = http.get(`${base(i)}/places/search?q=${q}`, json(riderTokens[i], 'places'))
  check(res, { 'places 200': (r) => r.status === 200 })
}

export function handleSummary(data) {
  const row = (name) => {
    const m = data.metrics[`http_req_duration{name:${name}}`]
    return m
      ? `| ${name} | ${m.values['p(50)'].toFixed(0)} | ${m.values['p(95)'].toFixed(0)} | ${m.values['p(99)'].toFixed(0)} |`
      : `| ${name} | – | – | – |`
  }
  const reqs = data.metrics.http_reqs.values
  const failed = data.metrics.http_req_failed.values.rate
  const broken = Object.entries(data.metrics)
    .filter(([, m]) => m.thresholds && Object.values(m.thresholds).some((t) => !t.ok))
    .map(([name]) => name)
  const md = [
    `## Load test (${__ENV.PROFILE || 'rush'})`,
    '',
    `${reqs.count} requests, ${reqs.rate.toFixed(1)}/s, ${(failed * 100).toFixed(2)}% failed.`,
    broken.length ? `**Thresholds broken:** ${broken.join(', ')}` : 'All thresholds passed.',
    '',
    '| request | p50 ms | p95 ms | p99 ms |',
    '| --- | --- | --- | --- |',
    ...['ping', 'quote', 'book', 'cancel', 'history', 'places'].map(row),
    '',
    `Drivers taken offline for missed offers (expected, re-online): ${data.metrics.drivers_taken_offline?.values.count ?? 0}`,
  ].join('\n')
  return {
    stdout: `${md}\n`,
    'load/summary.md': md,
    'load/summary.json': JSON.stringify(data, null, 2),
  }
}
