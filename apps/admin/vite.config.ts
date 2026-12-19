import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type {
  AuthSession,
  DriverSummary,
  FareBreakdown,
  Place,
  SavedPlace,
  Trip,
  TripStatus,
  VehicleType,
} from '@choloo/types'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import type { Plugin } from 'vite'

interface DhakaLandmark extends Place {
  bnAliases: string[]
}

const DHAKA_LANDMARKS: DhakaLandmark[] = [
  {
    address: 'Dhanmondi 27, Dhaka',
    lat: 23.7465,
    lng: 90.3763,
    bnAliases: ['ধানমন্ডি', 'ধানমন্ডি ২৭', 'dhanmondi'],
  },
  {
    address: 'Gulshan 1 Circle, Dhaka',
    lat: 23.7806,
    lng: 90.4166,
    bnAliases: ['গুলশান', 'গুলশান ১', 'gulshan'],
  },
  {
    address: 'Gulshan 2 Circle, Dhaka',
    lat: 23.7925,
    lng: 90.4143,
    bnAliases: ['গুলশান ২', 'gulshan 2'],
  },
  {
    address: 'Banani 11, Dhaka',
    lat: 23.7937,
    lng: 90.4066,
    bnAliases: ['বনানী', 'বনানী ১১', 'banani'],
  },
  {
    address: 'Uttara Sector 7, Dhaka',
    lat: 23.8759,
    lng: 90.3795,
    bnAliases: ['উত্তরা', 'উত্তরা সেক্টর ৭', 'uttara'],
  },
  {
    address: 'Mirpur 10 Circle, Dhaka',
    lat: 23.8069,
    lng: 90.3687,
    bnAliases: ['মিরপুর', 'মিরপুর ১০', 'mirpur'],
  },
  {
    address: 'Motijheel, Dhaka',
    lat: 23.733,
    lng: 90.4172,
    bnAliases: ['মতিঝিল', 'শাপলা চত্বর', 'motijheel'],
  },
  {
    address: 'Farmgate, Dhaka',
    lat: 23.7561,
    lng: 90.3872,
    bnAliases: ['ফার্মগেট', 'farmgate'],
  },
  {
    address: 'Shahbag, Dhaka',
    lat: 23.738,
    lng: 90.3958,
    bnAliases: ['শাহবাগ', 'shahbag'],
  },
  {
    address: 'Mohakhali Bus Terminal, Dhaka',
    lat: 23.7783,
    lng: 90.4056,
    bnAliases: ['মহাখালী', 'mohakhali'],
  },
  {
    address: 'Hazrat Shahjalal International Airport, Dhaka',
    lat: 23.8433,
    lng: 90.3978,
    bnAliases: ['এয়ারপোর্ট', 'বিমানবন্দর', 'airport'],
  },
  {
    address: 'Kamalapur Railway Station, Dhaka',
    lat: 23.7326,
    lng: 90.4258,
    bnAliases: ['কমলাপুর', 'রেলওয়ে স্টেশন', 'kamalapur'],
  },
  {
    address: 'Bashundhara City Shopping Complex, Dhaka',
    lat: 23.7512,
    lng: 90.3908,
    bnAliases: ['বসুন্ধরা সিটি', 'পান্থপথ', 'bashundhara'],
  },
  {
    address: 'Jamuna Future Park, Dhaka',
    lat: 23.8138,
    lng: 90.4244,
    bnAliases: ['যমুনা ফিউচার পার্ক', 'কুড়িল', 'jamuna'],
  },
  {
    address: 'Bangladesh University of Engineering and Technology (BUET), Dhaka',
    lat: 23.7265,
    lng: 90.3925,
    bnAliases: ['বুয়েট', 'buet'],
  },
  {
    address: 'University of Dhaka, Dhaka',
    lat: 23.734,
    lng: 90.3927,
    bnAliases: ['ঢাকা বিশ্ববিদ্যালয়', 'টিএসসি', 'du'],
  },
]

const SAMPLE_DRIVERS: Record<VehicleType, DriverSummary> = {
  bike: {
    id: 'driver-bike-1',
    name: 'তানভীর আহমেদ',
    photoUrl: null,
    vehicleType: 'bike',
    vehicleModel: 'Yamaha FZ-S V3',
    vehicleColor: 'Dark Blue',
    plateNumber: 'DHAKA-LA-42-8190',
    rating: 4.9,
    ratingCount: 318,
  },
  cng: {
    id: 'driver-cng-1',
    name: 'রফিকুল ইসলাম',
    photoUrl: null,
    vehicleType: 'cng',
    vehicleModel: 'Bajaj RE',
    vehicleColor: 'Green',
    plateNumber: 'DHAKA-THA-14-8821',
    rating: 4.7,
    ratingCount: 164,
  },
  car: {
    id: 'driver-car-1',
    name: 'করিম উদ্দিন',
    photoUrl: null,
    vehicleType: 'car',
    vehicleModel: 'Toyota Axio',
    vehicleColor: 'White',
    plateNumber: 'DHAKA-GA-21-4410',
    rating: 4.8,
    ratingCount: 242,
  },
}

const FARE_RULES: Record<
  VehicleType,
  { baseFare: number; perKm: number; perMinute: number; minimumFare: number }
> = {
  bike: { baseFare: 2000, perKm: 1200, perMinute: 100, minimumFare: 4000 },
  cng: { baseFare: 3000, perKm: 1800, perMinute: 150, minimumFare: 6000 },
  car: { baseFare: 5000, perKm: 3000, perMinute: 300, minimumFare: 12000 },
}

function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6_371_000
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

function computeFare(vehicleType: VehicleType, distanceMeters: number): FareBreakdown {
  const rule = FARE_RULES[vehicleType]
  const speedMetersPerSec = vehicleType === 'bike' ? 7.5 : vehicleType === 'cng' ? 6.0 : 5.5
  const durationSeconds = Math.max(180, Math.round(distanceMeters / speedMetersPerSec))
  const baseFare = rule.baseFare
  const distanceFare = Math.round((rule.perKm * distanceMeters) / 1000)
  const timeFare = Math.round((rule.perMinute * durationSeconds) / 60)
  const subtotal = baseFare + distanceFare + timeFare
  const minimumFareAdjustment = Math.max(rule.minimumFare - subtotal, 0)
  const beforeRounding = subtotal + minimumFareAdjustment
  const total = Math.ceil(beforeRounding / 100) * 100
  return {
    baseFare,
    distanceFare,
    timeFare,
    surge: 0,
    minimumFareAdjustment,
    rounding: total - beforeRounding,
    total,
  }
}

const INITIAL_TRIPS: Trip[] = [
  {
    id: 'trip-1001',
    riderId: 'rider-demo-1',
    driverId: 'driver-car-1',
    vehicleType: 'car',
    status: 'completed',
    pickup: { address: 'Dhanmondi 27, Dhaka', lat: 23.7465, lng: 90.3763 },
    dropoff: { address: 'Gulshan 2 Circle, Dhaka', lat: 23.7925, lng: 90.4143 },
    quotedFare: 32000,
    fare: computeFare('car', 6400),
    driver: SAMPLE_DRIVERS.car,
    riderRating: 5,
    distanceMeters: 6400,
    requestedAt: new Date(Date.now() - 4 * 3600_000).toISOString(),
    completedAt: new Date(Date.now() - 3.5 * 3600_000).toISOString(),
  },
  {
    id: 'trip-1002',
    riderId: 'rider-demo-1',
    driverId: 'driver-cng-1',
    vehicleType: 'cng',
    status: 'completed',
    pickup: { address: 'Mirpur 10 Circle, Dhaka', lat: 23.8069, lng: 90.3687 },
    dropoff: { address: 'Farmgate, Dhaka', lat: 23.7561, lng: 90.3872 },
    quotedFare: computeFare('cng', 5950).total,
    fare: computeFare('cng', 5950),
    driver: SAMPLE_DRIVERS.cng,
    riderRating: 4,
    distanceMeters: 5950,
    requestedAt: new Date(Date.now() - 28 * 3600_000).toISOString(),
    completedAt: new Date(Date.now() - 27.5 * 3600_000).toISOString(),
  },
  {
    id: 'trip-1003',
    riderId: 'rider-3',
    driverId: 'driver-bike-1',
    vehicleType: 'bike',
    status: 'in_progress',
    pickup: { address: 'Banani 11, Dhaka', lat: 23.7937, lng: 90.4066 },
    dropoff: { address: 'Motijheel, Dhaka', lat: 23.733, lng: 90.4172 },
    quotedFare: computeFare('bike', 6840).total,
    fare: computeFare('bike', 6840),
    driver: SAMPLE_DRIVERS.bike,
    riderRating: null,
    distanceMeters: 6840,
    requestedAt: new Date(Date.now() - 12 * 60_000).toISOString(),
    completedAt: null,
  },
]

const INITIAL_SAVED_PLACES: SavedPlace[] = [
  {
    id: 'saved-home-1',
    label: 'home',
    name: null,
    place: { address: 'Dhanmondi 27, Dhaka', lat: 23.7465, lng: 90.3763 },
  },
  {
    id: 'saved-work-1',
    label: 'work',
    name: null,
    place: { address: 'Gulshan 2 Circle, Dhaka', lat: 23.7925, lng: 90.4143 },
  },
]

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {})
      } catch {
        resolve({})
      }
    })
  })
}

function sendJson(res: ServerResponse, status: number, body?: unknown): void {
  res.statusCode = status
  if (body === undefined) {
    res.end()
    return
  }
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
}

type PaymentPreference = 'cash' | 'bkash' | 'nagad'

interface RiderProfileRecord {
  id: string
  phone: string
  name: string | null
  email: string | null
  emergencyContact: string | null
  preferredPayment: PaymentPreference
  role: 'rider'
  createdAt: string
}

interface StoredSavedPlace extends SavedPlace {
  ownerId: string
}

interface PendingOtp {
  code: string
  expiresAtMs: number
}

const SESSION_COOKIE_NAME = 'choloo_rider_sid'
const OTP_TTL_MS = 5 * 60_000
const BD_PHONE_RE = /^01[3-9]\d{8}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ACTIVE_STATUSES: TripStatus[] = ['requested', 'accepted', 'driver_arrived', 'in_progress']

function parseCookies(cookieHeader: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>()
  if (!cookieHeader) return cookies
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    if (key) cookies.set(key, decodeURIComponent(val))
  }
  return cookies
}

function setSessionCookie(res: ServerResponse, token: string): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${7 * 24 * 3600}; HttpOnly; Secure; SameSite=None; Partitioned`,
  )
}

function clearSessionCookie(res: ServerResponse): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`,
  )
}

function passesCsrfCheck(req: IncomingMessage): boolean {
  if (req.headers['x-requested-with']) return true
  const origin = req.headers['origin']
  const host = req.headers['x-forwarded-host'] ?? req.headers['host']
  if (typeof origin !== 'string' || typeof host !== 'string') return false
  try {
    return new URL(origin).host === host.split(',')[0]?.trim()
  } catch {
    return false
  }
}

function safeCodeEquals(actual: string, expected: string): boolean {
  const a = Buffer.from(actual, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function isValidCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function parsePlace(raw: unknown): Place | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const address = typeof record['address'] === 'string' ? record['address'].trim() : ''
  const lat = record['lat']
  const lng = record['lng']
  if (
    !address ||
    address.length > 240 ||
    !isValidCoordinate(lat, -90, 90) ||
    !isValidCoordinate(lng, -180, 180)
  ) {
    return null
  }
  return { address, lat, lng }
}

function createApiFallbackMiddleware() {
  const pendingOtps = new Map<string, PendingOtp>()
  const usersByPhone = new Map<string, RiderProfileRecord>()
  const usersById = new Map<string, RiderProfileRecord>()
  const sessionsByToken = new Map<string, string>()
  const trips: Trip[] = [...INITIAL_TRIPS]
  const savedPlaces: StoredSavedPlace[] = INITIAL_SAVED_PLACES.map((item) => ({
    ...item,
    ownerId: 'rider-demo-1',
  }))
  const tripCreatedMs = new Map<string, number>()

  // Seed one returning passenger profile so 01711223344 shows realistic past rides after login.
  const demoPassenger: RiderProfileRecord = {
    id: 'rider-demo-1',
    phone: '01711223344',
    name: 'রহমান আহমেদ',
    email: null,
    emergencyContact: null,
    preferredPayment: 'cash',
    role: 'rider',
    createdAt: '2026-01-15T06:00:00.000Z',
  }
  usersByPhone.set(demoPassenger.phone, demoPassenger)
  usersById.set(demoPassenger.id, demoPassenger)

  function resolveSession(
    req: IncomingMessage,
  ): { token: string; user: RiderProfileRecord; viaCookie: boolean } | null {
    const authHeader = req.headers['authorization']
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim()
      const userId = sessionsByToken.get(token)
      const user = userId ? usersById.get(userId) : undefined
      if (user) return { token, user, viaCookie: false }
    }
    const cookieToken = parseCookies(req.headers['cookie']).get(SESSION_COOKIE_NAME)
    if (cookieToken) {
      const userId = sessionsByToken.get(cookieToken)
      const user = userId ? usersById.get(userId) : undefined
      if (user) return { token: cookieToken, user, viaCookie: true }
    }
    return null
  }

  function requireAuth(
    req: IncomingMessage,
    res: ServerResponse,
    isMutation: boolean,
  ): { token: string; user: RiderProfileRecord } | null {
    const resolved = resolveSession(req)
    if (!resolved) {
      sendJson(res, 401, { message: 'Please sign in to continue' })
      return null
    }
    if (resolved.viaCookie && isMutation && !passesCsrfCheck(req)) {
      sendJson(res, 403, { message: 'Request rejected' })
      return null
    }
    return resolved
  }

  function toPublicSavedPlace(item: StoredSavedPlace): SavedPlace {
    return {
      id: item.id,
      label: item.label,
      name: item.name,
      place: item.place,
    }
  }

  /** Automatically advance active rider-created trips so the rider sees live progress. */
  function syncSimulatedTrip(trip: Trip): Trip {
    const createdAt = tripCreatedMs.get(trip.id)
    if (!createdAt || trip.status === 'completed' || trip.status === 'cancelled') return trip
    const elapsedSec = (Date.now() - createdAt) / 1000
    if (elapsedSec >= 65) {
      trip.status = 'completed'
      trip.completedAt = new Date().toISOString()
    } else if (elapsedSec >= 19) {
      trip.status = 'in_progress'
    } else if (elapsedSec >= 14) {
      trip.status = 'driver_arrived'
    } else if (elapsedSec >= 3) {
      trip.status = 'accepted'
      trip.driver = SAMPLE_DRIVERS[trip.vehicleType]
      trip.driverId = trip.driver.id
    }
    return trip
  }

  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url ?? ''
    if (!url.startsWith('/api/v1/')) {
      next()
      return
    }

    const parsed = new URL(url, 'http://localhost:3000')
    const reqPath = parsed.pathname

    if (req.method === 'POST' && reqPath === '/api/v1/auth/otp/request') {
      const body = await readJsonBody(req)
      const phone = typeof body['phone'] === 'string' ? body['phone'].trim() : ''
      if (!BD_PHONE_RE.test(phone)) {
        sendJson(res, 400, { message: 'Enter an 11-digit Bangladeshi mobile number' })
        return
      }
      pendingOtps.set(phone, {
        code: '123456',
        expiresAtMs: Date.now() + OTP_TTL_MS,
      })
      console.warn(`[Choloo Mock] OTP for ${phone}: 123456`)
      sendJson(res, 200, { exists: usersByPhone.has(phone) })
      return
    }

    if (req.method === 'POST' && reqPath === '/api/v1/auth/otp/verify') {
      const body = await readJsonBody(req)
      const phone = typeof body['phone'] === 'string' ? body['phone'].trim() : ''
      const code = typeof body['code'] === 'string' ? body['code'].trim() : ''
      const rawName = typeof body['name'] === 'string' ? body['name'].trim() : ''
      const rawEmail = typeof body['email'] === 'string' ? body['email'].trim() : ''

      if (!BD_PHONE_RE.test(phone)) {
        sendJson(res, 400, { message: 'Enter an 11-digit Bangladeshi mobile number' })
        return
      }
      const pending = pendingOtps.get(phone)
      if (!pending || pending.expiresAtMs < Date.now() || !safeCodeEquals(code, pending.code)) {
        sendJson(res, 401, { message: 'Wrong or expired code' })
        return
      }
      if (rawEmail && (rawEmail.length > 120 || !EMAIL_RE.test(rawEmail))) {
        sendJson(res, 400, { message: 'Enter a valid email address' })
        return
      }

      pendingOtps.delete(phone)

      let user = usersByPhone.get(phone)
      if (!user) {
        user = {
          id: `rider-${randomBytes(8).toString('hex')}`,
          phone,
          name: rawName ? rawName.slice(0, 80) : null,
          email: rawEmail || null,
          emergencyContact: null,
          preferredPayment: 'cash',
          role: 'rider',
          createdAt: new Date().toISOString(),
        }
        usersByPhone.set(phone, user)
        usersById.set(user.id, user)
      } else {
        if (rawName) user.name = rawName.slice(0, 80)
        if (rawEmail) user.email = rawEmail
      }

      const accessToken = randomBytes(32).toString('base64url')
      sessionsByToken.set(accessToken, user.id)
      setSessionCookie(res, accessToken)

      const session: AuthSession = {
        accessToken,
        user,
      }
      sendJson(res, 200, session)
      return
    }

    if (req.method === 'GET' && reqPath === '/api/v1/auth/me') {
      const resolved = resolveSession(req)
      if (!resolved) {
        sendJson(res, 401, { message: 'Not signed in' })
        return
      }
      sendJson(res, 200, { user: resolved.user })
      return
    }

    if (req.method === 'POST' && reqPath === '/api/v1/auth/logout') {
      const resolved = resolveSession(req)
      if (resolved) {
        if (resolved.viaCookie && !passesCsrfCheck(req)) {
          sendJson(res, 403, { message: 'Request rejected' })
          return
        }
        sessionsByToken.delete(resolved.token)
      }
      clearSessionCookie(res)
      sendJson(res, 204)
      return
    }

    if (req.method === 'GET' && reqPath === '/api/v1/profile') {
      const auth = requireAuth(req, res, false)
      if (!auth) return
      sendJson(res, 200, auth.user)
      return
    }

    if (req.method === 'PATCH' && reqPath === '/api/v1/profile') {
      const auth = requireAuth(req, res, true)
      if (!auth) return
      const body = await readJsonBody(req)

      if ('name' in body) {
        const name = typeof body['name'] === 'string' ? body['name'].trim() : ''
        if (name.length > 80) {
          sendJson(res, 400, { message: 'Name must be 80 characters or fewer' })
          return
        }
        auth.user.name = name || null
      }

      if ('email' in body) {
        const rawEmail =
          body['email'] === null ? '' : typeof body['email'] === 'string' ? body['email'].trim() : ''
        if (rawEmail && (rawEmail.length > 120 || !EMAIL_RE.test(rawEmail))) {
          sendJson(res, 400, { message: 'Enter a valid email address' })
          return
        }
        auth.user.email = rawEmail || null
      }

      if ('emergencyContact' in body) {
        const rawContact =
          body['emergencyContact'] === null
            ? ''
            : typeof body['emergencyContact'] === 'string'
              ? body['emergencyContact'].trim()
              : ''
        if (rawContact && !BD_PHONE_RE.test(rawContact)) {
          sendJson(res, 400, { message: 'Enter an 11-digit Bangladeshi mobile number' })
          return
        }
        auth.user.emergencyContact = rawContact || null
      }

      if ('preferredPayment' in body) {
        const payment = body['preferredPayment']
        if (payment === 'cash' || payment === 'bkash' || payment === 'nagad') {
          auth.user.preferredPayment = payment
        } else {
          sendJson(res, 400, { message: 'Invalid payment method' })
          return
        }
      }

      sendJson(res, 200, auth.user)
      return
    }

    if (req.method === 'GET' && reqPath === '/api/v1/places/search') {
      const q = (parsed.searchParams.get('q') ?? '').trim()
      const lower = q.toLowerCase()
      const matches = lower
        ? DHAKA_LANDMARKS.filter(
            (p) =>
              p.address.toLowerCase().includes(lower) ||
              p.bnAliases.some((alias) => alias.toLowerCase().includes(lower)),
          )
        : DHAKA_LANDMARKS
      const results: Place[] = matches
        .slice(0, 8)
        .map(({ address, lat, lng }) => ({ address, lat, lng }))

      if (q.length >= 3 && results.length < 4) {
        try {
          const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
            `${q}, Dhaka, Bangladesh`,
          )}&limit=5&viewbox=90.30,23.92,90.52,23.66&bounded=1`
          const nomRes = await fetch(nomUrl, {
            headers: { 'User-Agent': 'CholooRideShareDemo/1.0' },
            signal: AbortSignal.timeout(2500),
          })
          if (nomRes.ok) {
            const nomData = (await nomRes.json()) as Array<{
              display_name?: string
              lat?: string
              lon?: string
            }>
            for (const item of nomData) {
              const lat = Number(item.lat)
              const lng = Number(item.lon)
              const address = item.display_name?.split(',').slice(0, 3).join(',').trim()
              if (
                address &&
                Number.isFinite(lat) &&
                Number.isFinite(lng) &&
                !results.some((r) => r.address === address)
              ) {
                results.push({ address, lat, lng })
              }
            }
          }
        } catch {
          // Keep local Dhaka landmarks if Nominatim times out.
        }
      }

      sendJson(res, 200, results.slice(0, 8))
      return
    }

    if (req.method === 'GET' && reqPath === '/api/v1/places/saved') {
      const auth = requireAuth(req, res, false)
      if (!auth) return
      const mine = savedPlaces.filter((item) => item.ownerId === auth.user.id).map(toPublicSavedPlace)
      sendJson(res, 200, mine)
      return
    }

    if (req.method === 'POST' && reqPath === '/api/v1/places/saved') {
      const auth = requireAuth(req, res, true)
      if (!auth) return
      const body = await readJsonBody(req)
      const label =
        body['label'] === 'home' || body['label'] === 'work' || body['label'] === 'other'
          ? body['label']
          : 'other'
      const name = typeof body['name'] === 'string' ? body['name'].trim().slice(0, 60) || null : null
      const place = parsePlace(body['place'])
      if (!place) {
        sendJson(res, 400, { message: 'Invalid place' })
        return
      }
      if (label === 'home' || label === 'work') {
        const existingIdx = savedPlaces.findIndex(
          (p) => p.ownerId === auth.user.id && p.label === label,
        )
        if (existingIdx >= 0) savedPlaces.splice(existingIdx, 1)
      }
      const created: StoredSavedPlace = {
        id: `saved-${randomBytes(6).toString('hex')}`,
        ownerId: auth.user.id,
        label,
        name,
        place,
      }
      savedPlaces.unshift(created)
      sendJson(res, 201, toPublicSavedPlace(created))
      return
    }

    if (req.method === 'DELETE' && reqPath.startsWith('/api/v1/places/saved/')) {
      const auth = requireAuth(req, res, true)
      if (!auth) return
      const id = reqPath.slice('/api/v1/places/saved/'.length)
      const idx = savedPlaces.findIndex((p) => p.id === id && p.ownerId === auth.user.id)
      if (idx < 0) {
        sendJson(res, 404, { message: 'Saved place not found' })
        return
      }
      savedPlaces.splice(idx, 1)
      sendJson(res, 204)
      return
    }

    if (req.method === 'GET' && reqPath === '/api/v1/trips/active') {
      const auth = requireAuth(req, res, false)
      if (!auth) return
      const active = trips
        .filter((t) => t.riderId === auth.user.id)
        .map(syncSimulatedTrip)
        .find((t) => ACTIVE_STATUSES.includes(t.status))
      sendJson(res, 200, active ?? null)
      return
    }

    if (req.method === 'GET' && reqPath === '/api/v1/trips/me') {
      const auth = requireAuth(req, res, false)
      if (!auth) return
      const mine = trips.filter((t) => t.riderId === auth.user.id).map(syncSimulatedTrip)
      sendJson(res, 200, mine)
      return
    }

    if (req.method === 'POST' && reqPath === '/api/v1/trips') {
      const auth = requireAuth(req, res, true)
      if (!auth) return
      const body = await readJsonBody(req)
      const pickup = parsePlace(body['pickup'])
      const dropoff = parsePlace(body['dropoff'])
      const vehicleType =
        body['vehicleType'] === 'bike' ||
        body['vehicleType'] === 'cng' ||
        body['vehicleType'] === 'car'
          ? body['vehicleType']
          : 'bike'
      if (!pickup || !dropoff) {
        sendJson(res, 400, { message: 'Pickup and dropoff are required' })
        return
      }
      const existingActive = trips
        .filter((t) => t.riderId === auth.user.id)
        .map(syncSimulatedTrip)
        .find((t) => ACTIVE_STATUSES.includes(t.status))
      if (existingActive) {
        sendJson(res, 409, { message: 'You already have a trip in progress' })
        return
      }

      let distanceMeters = Math.max(800, Math.round(haversineMeters(pickup, dropoff) * 1.28))
      try {
        const osrmRes = await fetch(
          `https://router.project-osrm.org/route/v1/driving/${pickup.lng},${pickup.lat};${dropoff.lng},${dropoff.lat}?overview=false`,
          { signal: AbortSignal.timeout(2500) },
        )
        if (osrmRes.ok) {
          const osrmData = (await osrmRes.json()) as {
            code?: string
            routes?: Array<{ distance?: number }>
          }
          const roadDist = osrmData.routes?.[0]?.distance
          if (osrmData.code === 'Ok' && typeof roadDist === 'number' && roadDist > 0) {
            distanceMeters = Math.max(800, Math.round(roadDist))
          }
        }
      } catch {
        // Keep estimated road distance if OSRM times out.
      }
      const fare = computeFare(vehicleType, distanceMeters)
      const trip: Trip = {
        id: `trip-${randomBytes(6).toString('hex')}`,
        riderId: auth.user.id,
        driverId: null,
        vehicleType,
        status: 'requested',
        pickup,
        dropoff,
        quotedFare: fare.total,
        fare,
        driver: null,
        riderRating: null,
        distanceMeters,
        requestedAt: new Date().toISOString(),
        completedAt: null,
      }
      trips.unshift(trip)
      tripCreatedMs.set(trip.id, Date.now())
      sendJson(res, 201, trip)
      return
    }

    const tripCancelMatch = reqPath.match(/^\/api\/v1\/trips\/([^/]+)\/cancel$/)
    if (req.method === 'POST' && tripCancelMatch) {
      const auth = requireAuth(req, res, true)
      if (!auth) return
      const trip = trips.find((t) => t.id === tripCancelMatch[1] && t.riderId === auth.user.id)
      if (!trip) {
        sendJson(res, 404, { message: 'Trip not found' })
        return
      }
      trip.status = 'cancelled'
      tripCreatedMs.delete(trip.id)
      sendJson(res, 200, trip)
      return
    }

    const tripRateMatch = reqPath.match(/^\/api\/v1\/trips\/([^/]+)\/rate$/)
    if (req.method === 'POST' && tripRateMatch) {
      const auth = requireAuth(req, res, true)
      if (!auth) return
      const body = await readJsonBody(req)
      const trip = trips.find((t) => t.id === tripRateMatch[1] && t.riderId === auth.user.id)
      if (!trip) {
        sendJson(res, 404, { message: 'Trip not found' })
        return
      }
      const score = typeof body['score'] === 'number' ? body['score'] : 5
      trip.riderRating = Math.min(5, Math.max(1, Math.round(score)))
      sendJson(res, 200, trip)
      return
    }

    const tripAdvanceMatch = reqPath.match(/^\/api\/v1\/trips\/([^/]+)\/advance$/)
    if (req.method === 'POST' && tripAdvanceMatch) {
      const auth = requireAuth(req, res, true)
      if (!auth) return
      const trip = trips.find((t) => t.id === tripAdvanceMatch[1] && t.riderId === auth.user.id)
      if (!trip) {
        sendJson(res, 404, { message: 'Trip not found' })
        return
      }
      if (trip.status === 'requested') {
        trip.status = 'accepted'
        trip.driver = SAMPLE_DRIVERS[trip.vehicleType]
        trip.driverId = trip.driver.id
      } else if (trip.status === 'accepted') {
        trip.status = 'driver_arrived'
      } else if (trip.status === 'driver_arrived') {
        trip.status = 'in_progress'
      } else if (trip.status === 'in_progress') {
        trip.status = 'completed'
        trip.completedAt = new Date().toISOString()
      }
      sendJson(res, 200, trip)
      return
    }

    const tripGetMatch = reqPath.match(/^\/api\/v1\/trips\/([^/]+)$/)
    if (req.method === 'GET' && tripGetMatch) {
      const auth = requireAuth(req, res, false)
      if (!auth) return
      const trip = trips.find((t) => t.id === tripGetMatch[1] && t.riderId === auth.user.id)
      if (!trip) {
        sendJson(res, 404, { message: 'Trip not found' })
        return
      }
      sendJson(res, 200, syncSimulatedTrip(trip))
      return
    }

    sendJson(res, 404, { message: 'Not found' })
  }
}

function cholooMockApiPlugin(): Plugin {
  const middleware = createApiFallbackMiddleware()
  return {
    name: 'choloo-mock-api',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}

const externalApiUrl = /^https?:\/\//.test(process.env.VITE_API_URL ?? '')
  ? process.env.VITE_API_URL
  : undefined

export default defineConfig(({ mode }) => {
  const rootDir = path.resolve(import.meta.dirname, '../..')
  const customEnvDir = path.resolve(import.meta.dirname, '../../env')
  const rootEnv = loadEnv(mode, rootDir, '')
  const folderEnv = loadEnv(mode, customEnvDir, '')
  const googleMapsKey =
    folderEnv['VITE_GOOGLE_MAPS_API_KEY'] ||
    folderEnv['GOOGLE_MAPS_API_KEY'] ||
    rootEnv['VITE_GOOGLE_MAPS_API_KEY'] ||
    rootEnv['GOOGLE_MAPS_API_KEY'] ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  const googleMapsMapId =
    folderEnv['VITE_GOOGLE_MAPS_MAP_ID'] ||
    rootEnv['VITE_GOOGLE_MAPS_MAP_ID'] ||
    process.env.VITE_GOOGLE_MAPS_MAP_ID ||
    ''

  return {
    plugins: [react(), tailwindcss(), ...(externalApiUrl ? [] : [cholooMockApiPlugin()])],
    define: {
      'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify(googleMapsKey),
      'import.meta.env.VITE_GOOGLE_MAPS_MAP_ID': JSON.stringify(googleMapsMapId),
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      ...(externalApiUrl ? { proxy: { '/api': externalApiUrl } } : {}),
    },
  }
})
