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

const ACTIVE_STATUSES: TripStatus[] = ['requested', 'accepted', 'driver_arrived', 'in_progress']

function createApiFallbackMiddleware() {
  const pendingOtps = new Map<string, string>()
  const trips: Trip[] = [...INITIAL_TRIPS]
  const savedPlaces: SavedPlace[] = [...INITIAL_SAVED_PLACES]
  const tripCreatedMs = new Map<string, number>()

  /** Automatically advance active rider-created trips so the rider sees live progress. */
  function syncSimulatedTrip(trip: Trip): Trip {
    const createdAt = tripCreatedMs.get(trip.id)
    if (!createdAt || trip.status === 'completed' || trip.status === 'cancelled') return trip
    const elapsedSec = (Date.now() - createdAt) / 1000
    if (elapsedSec >= 16) {
      trip.status = 'completed'
      trip.completedAt = new Date().toISOString()
    } else if (elapsedSec >= 9) {
      trip.status = 'in_progress'
    } else if (elapsedSec >= 5.5) {
      trip.status = 'driver_arrived'
    } else if (elapsedSec >= 2.2) {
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
    const path = parsed.pathname

    if (req.method === 'POST' && path === '/api/v1/auth/otp/request') {
      const body = await readJsonBody(req)
      const phone = typeof body['phone'] === 'string' ? body['phone'] : ''
      if (!/^01[3-9]\d{8}$/.test(phone)) {
        sendJson(res, 400, { message: 'Enter an 11-digit Bangladeshi mobile number' })
        return
      }
      pendingOtps.set(phone, '123456')
      console.warn(`[Choloo Mock] OTP for ${phone}: 123456 (any 6-digit code accepted)`)
      sendJson(res, 204)
      return
    }

    if (req.method === 'POST' && path === '/api/v1/auth/otp/verify') {
      const body = await readJsonBody(req)
      const phone = typeof body['phone'] === 'string' ? body['phone'] : ''
      const code = typeof body['code'] === 'string' ? body['code'] : ''
      const requestedRole = body['role'] === 'admin' ? 'admin' : 'rider'
      if (!/^\d{6}$/.test(code)) {
        sendJson(res, 401, { message: 'Wrong or expired code' })
        return
      }
      pendingOtps.delete(phone)
      const session: AuthSession = {
        accessToken: `demo-${requestedRole}-token-${phone}`,
        user: {
          id: requestedRole === 'admin' ? 'admin-demo-1' : 'rider-demo-1',
          phone,
          name: requestedRole === 'admin' ? 'Operations Admin' : 'যাত্রী (Demo Rider)',
          role: requestedRole,
          createdAt: new Date().toISOString(),
        },
      }
      sendJson(res, 200, session)
      return
    }

    if (req.method === 'GET' && path === '/api/v1/places/search') {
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

    if (req.method === 'GET' && path === '/api/v1/places/saved') {
      sendJson(res, 200, savedPlaces)
      return
    }

    if (req.method === 'POST' && path === '/api/v1/places/saved') {
      const body = await readJsonBody(req)
      const label =
        body['label'] === 'home' || body['label'] === 'work' || body['label'] === 'other'
          ? body['label']
          : 'other'
      const name = typeof body['name'] === 'string' ? body['name'] : null
      const place = body['place'] as Place | undefined
      if (!place?.address) {
        sendJson(res, 400, { message: 'Invalid place' })
        return
      }
      if (label === 'home' || label === 'work') {
        const existingIdx = savedPlaces.findIndex((p) => p.label === label)
        if (existingIdx >= 0) savedPlaces.splice(existingIdx, 1)
      }
      const created: SavedPlace = {
        id: `saved-${Date.now()}`,
        label,
        name,
        place,
      }
      savedPlaces.unshift(created)
      sendJson(res, 201, created)
      return
    }

    if (req.method === 'DELETE' && path.startsWith('/api/v1/places/saved/')) {
      const id = path.slice('/api/v1/places/saved/'.length)
      const idx = savedPlaces.findIndex((p) => p.id === id)
      if (idx >= 0) savedPlaces.splice(idx, 1)
      sendJson(res, 204)
      return
    }

    if (req.method === 'GET' && path === '/api/v1/trips/active') {
      const active = trips
        .filter((t) => t.riderId === 'rider-demo-1')
        .map(syncSimulatedTrip)
        .find((t) => ACTIVE_STATUSES.includes(t.status))
      sendJson(res, 200, active ?? null)
      return
    }

    if (req.method === 'GET' && path === '/api/v1/trips/me') {
      const mine = trips.filter((t) => t.riderId === 'rider-demo-1').map(syncSimulatedTrip)
      sendJson(res, 200, mine)
      return
    }

    if (req.method === 'POST' && path === '/api/v1/trips') {
      const body = await readJsonBody(req)
      const pickup = body['pickup'] as Place | undefined
      const dropoff = body['dropoff'] as Place | undefined
      const vehicleType =
        body['vehicleType'] === 'bike' ||
        body['vehicleType'] === 'cng' ||
        body['vehicleType'] === 'car'
          ? body['vehicleType']
          : 'bike'
      if (!pickup?.address || !dropoff?.address) {
        sendJson(res, 400, { message: 'Pickup and dropoff are required' })
        return
      }
      const existingActive = trips
        .filter((t) => t.riderId === 'rider-demo-1')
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
        id: `trip-${Date.now()}`,
        riderId: 'rider-demo-1',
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

    const tripCancelMatch = path.match(/^\/api\/v1\/trips\/([^/]+)\/cancel$/)
    if (req.method === 'POST' && tripCancelMatch) {
      const trip = trips.find((t) => t.id === tripCancelMatch[1])
      if (!trip) {
        sendJson(res, 404, { message: 'Trip not found' })
        return
      }
      trip.status = 'cancelled'
      tripCreatedMs.delete(trip.id)
      sendJson(res, 200, trip)
      return
    }

    const tripRateMatch = path.match(/^\/api\/v1\/trips\/([^/]+)\/rate$/)
    if (req.method === 'POST' && tripRateMatch) {
      const body = await readJsonBody(req)
      const trip = trips.find((t) => t.id === tripRateMatch[1])
      if (!trip) {
        sendJson(res, 404, { message: 'Trip not found' })
        return
      }
      const score = typeof body['score'] === 'number' ? body['score'] : 5
      trip.riderRating = Math.min(5, Math.max(1, Math.round(score)))
      sendJson(res, 200, trip)
      return
    }

    const tripAdvanceMatch = path.match(/^\/api\/v1\/trips\/([^/]+)\/advance$/)
    if (req.method === 'POST' && tripAdvanceMatch) {
      const trip = trips.find((t) => t.id === tripAdvanceMatch[1])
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

    const tripGetMatch = path.match(/^\/api\/v1\/trips\/([^/]+)$/)
    if (req.method === 'GET' && tripGetMatch) {
      const trip = trips.find((t) => t.id === tripGetMatch[1])
      if (!trip) {
        sendJson(res, 404, { message: 'Trip not found' })
        return
      }
      sendJson(res, 200, syncSimulatedTrip(trip))
      return
    }

    if (req.method === 'GET' && path === '/api/v1/admin/trips') {
      const auth = req.headers['authorization']
      if (!auth?.startsWith('Bearer ')) {
        sendJson(res, 401, { message: 'Unauthorized' })
        return
      }
      const status = parsed.searchParams.get('status')
      const synced = trips.map(syncSimulatedTrip)
      const filtered = status ? synced.filter((t) => t.status === status) : synced
      sendJson(res, 200, filtered)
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

  return {
    plugins: [react(), tailwindcss(), ...(externalApiUrl ? [] : [cholooMockApiPlugin()])],
    define: {
      'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify(googleMapsKey),
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      ...(externalApiUrl ? { proxy: { '/api': externalApiUrl } } : {}),
    },
  }
})
