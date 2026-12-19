import { useQuery } from '@tanstack/react-query'
import type { Coordinates, Language } from '@choloo/types'
import { haversineMeters, nearestDhakaArea } from './fare'

export interface RouteStep {
  instruction: string
  roadName: string
  distanceMeters: number
}

export interface RoadRoute {
  coordinates: [number, number][]
  distanceMeters: number
  durationSeconds: number
  steps: RouteStep[]
  isEstimated: boolean
}

interface OsrmStep {
  distance?: number
  name?: string
  maneuver?: {
    type?: string
    modifier?: string
  }
}

interface OsrmResponse {
  code?: string
  routes?: Array<{
    distance?: number
    duration?: number
    geometry?: {
      coordinates?: [number, number][]
    }
    legs?: Array<{
      steps?: OsrmStep[]
    }>
  }>
}

function formatManeuver(step: OsrmStep, language: Language): string {
  const type = step.maneuver?.type ?? 'continue'
  const mod = step.maneuver?.modifier ?? ''
  const road = step.name?.trim()

  if (language === 'bn') {
    const roadLabel = road || 'মূল সড়ক'
    if (type === 'depart') return `${roadLabel} ধরে যাত্রা শুরু`
    if (type === 'arrive') return 'গন্তব্যে পৌঁছাবেন'
    if (type === 'roundabout' || type === 'rotary') return `গোলচত্বর ঘুরে ${roadLabel}`
    if (mod.includes('left')) return `বামে ঘুরে ${roadLabel}`
    if (mod.includes('right')) return `ডানে ঘুরে ${roadLabel}`
    if (mod === 'uturn') return `ইউ-টার্ন নিয়ে ${roadLabel}`
    return `${roadLabel} ধরে এগিয়ে যান`
  }

  const roadLabel = road || 'main road'
  if (type === 'depart') return `Head along ${roadLabel}`
  if (type === 'arrive') return 'Arrive at destination'
  if (type === 'roundabout' || type === 'rotary') return `Take roundabout onto ${roadLabel}`
  if (mod.includes('left')) return `Turn left onto ${roadLabel}`
  if (mod.includes('right')) return `Turn right onto ${roadLabel}`
  if (mod === 'uturn') return `Make a U-turn onto ${roadLabel}`
  return `Continue on ${roadLabel}`
}

function buildFallbackRoute(pickup: Coordinates, dropoff: Coordinates, language: Language): RoadRoute {
  const straightMeters = Math.max(500, haversineMeters(pickup, dropoff))
  const estimatedMeters = Math.round(straightMeters * 1.28)
  const durationSeconds = Math.max(180, Math.round(estimatedMeters / 6.2))
  return {
    coordinates: [
      [pickup.lat, pickup.lng],
      [dropoff.lat, dropoff.lng],
    ],
    distanceMeters: estimatedMeters,
    durationSeconds,
    steps: [
      {
        instruction:
          language === 'bn'
            ? 'আনুমানিক রুট (রাস্তার ডিরেকশন লোড হতে পারেনি)'
            : 'Estimated route (live road directions unavailable)',
        roadName: '',
        distanceMeters: estimatedMeters,
      },
    ],
    isEstimated: true,
  }
}

export async function fetchRoadRoute(
  pickup: Coordinates,
  dropoff: Coordinates,
  language: Language,
  signal?: AbortSignal,
): Promise<RoadRoute> {
  const url = `https://router.project-osrm.org/route/v1/driving/${pickup.lng},${pickup.lat};${dropoff.lng},${dropoff.lat}?overview=full&geometries=geojson&steps=true`
  try {
    const res = await fetch(url, { signal })
    if (!res.ok) return buildFallbackRoute(pickup, dropoff, language)
    const data = (await res.json()) as OsrmResponse
    const route = data.routes?.[0]
    const rawCoords = route?.geometry?.coordinates
    if (data.code !== 'Ok' || !route || !rawCoords || rawCoords.length < 2) {
      return buildFallbackRoute(pickup, dropoff, language)
    }

    const coordinates: [number, number][] = rawCoords.map(([lng, lat]) => [lat, lng])
    const rawSteps = route.legs?.[0]?.steps ?? []
    const steps: RouteStep[] = rawSteps
      .filter((step) => (step.distance ?? 0) >= 20 || step.maneuver?.type === 'arrive')
      .slice(0, 12)
      .map((step) => ({
        instruction: formatManeuver(step, language),
        roadName: step.name?.trim() ?? '',
        distanceMeters: Math.round(step.distance ?? 0),
      }))

    return {
      coordinates,
      distanceMeters: Math.max(500, Math.round(route.distance ?? haversineMeters(pickup, dropoff))),
      durationSeconds: Math.max(120, Math.round(route.duration ?? 300)),
      steps,
      isEstimated: false,
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
    return buildFallbackRoute(pickup, dropoff, language)
  }
}

export async function reverseGeocodeDhaka(
  coords: Coordinates,
  language: Language,
): Promise<string> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.lat}&lon=${coords.lng}&zoom=17&accept-language=${language}`
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) })
    if (!res.ok) return nearestDhakaArea(coords, language)
    const data = (await res.json()) as {
      address?: {
        road?: string
        neighbourhood?: string
        suburb?: string
        quarter?: string
        city_district?: string
      }
      name?: string
    }
    const addr = data.address
    const parts = [
      data.name || addr?.road,
      addr?.neighbourhood || addr?.quarter || addr?.suburb || addr?.city_district,
    ].filter((v): v is string => Boolean(v && v.trim()))
    if (parts.length > 0) {
      return [...new Set(parts)].slice(0, 2).join(', ')
    }
  } catch {
    // Fall back to nearest Dhaka landmark name.
  }
  return nearestDhakaArea(coords, language)
}

export function formatRoadDuration(seconds: number, language: Language): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60))
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  if (language === 'bn') {
    const fmt = new Intl.NumberFormat('bn-BD')
    if (hours === 0) return `${fmt.format(totalMinutes)} মিনিট`
    if (mins === 0) return `${fmt.format(hours)} ঘণ্টা`
    return `${fmt.format(hours)} ঘণ্টা ${fmt.format(mins)} মিনিট`
  }
  if (hours === 0) return `${totalMinutes} min`
  if (mins === 0) return `${hours} hr`
  return `${hours} hr ${mins} min`
}

export function useRoadRoute(
  pickup: Coordinates,
  dropoff: Coordinates | undefined,
  language: Language,
  enabled = true,
) {
  return useQuery({
    queryKey: [
      'rider',
      'road-route',
      pickup.lat.toFixed(4),
      pickup.lng.toFixed(4),
      dropoff ? dropoff.lat.toFixed(4) : null,
      dropoff ? dropoff.lng.toFixed(4) : null,
      language,
    ],
    queryFn: ({ signal }) => fetchRoadRoute(pickup, dropoff as Coordinates, language, signal),
    enabled: Boolean(dropoff) && enabled,
    staleTime: 5 * 60_000,
    retry: 1,
  })
}

export function interpolateAlongPath(
  coordinates: [number, number][],
  progress: number,
): [number, number] | null {
  if (coordinates.length === 0) return null
  if (coordinates.length === 1) return coordinates[0] ?? null
  const clamped = Math.max(0, Math.min(1, progress))

  let totalLen = 0
  const segLens: number[] = []
  for (let i = 1; i < coordinates.length; i += 1) {
    const prev = coordinates[i - 1]!
    const curr = coordinates[i]!
    const dist = Math.hypot(curr[0] - prev[0], curr[1] - prev[1])
    segLens.push(dist)
    totalLen += dist
  }
  if (totalLen === 0) return coordinates[0] ?? null

  const target = clamped * totalLen
  let acc = 0
  for (let i = 0; i < segLens.length; i += 1) {
    const seg = segLens[i]!
    if (acc + seg >= target) {
      const t = seg === 0 ? 0 : (target - acc) / seg
      const a = coordinates[i]!
      const b = coordinates[i + 1]!
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    }
    acc += seg
  }
  return coordinates[coordinates.length - 1] ?? null
}

export function computeHeadingDeg(from: [number, number], to: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const toDeg = (rad: number) => (rad * 180) / Math.PI
  const dLng = toRad(to[1] - from[1])
  const lat1 = toRad(from[0])
  const lat2 = toRad(to[0])
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  return (toDeg(Math.atan2(y, x)) + 360) % 360
}

export interface SplitPathResult {
  point: [number, number]
  headingDeg: number
  traveled: [number, number][]
  remaining: [number, number][]
  progress: number
}

export function splitPathAtProgress(
  coordinates: [number, number][],
  progress: number,
): SplitPathResult | null {
  if (coordinates.length === 0) return null
  if (coordinates.length === 1) {
    const only = coordinates[0]!
    return {
      point: only,
      headingDeg: 0,
      traveled: [only],
      remaining: [only],
      progress: 1,
    }
  }

  const clamped = Math.max(0, Math.min(1, progress))

  if (clamped <= 0) {
    const first = coordinates[0]!
    const second = coordinates[1]!
    return {
      point: first,
      headingDeg: computeHeadingDeg(first, second),
      traveled: [first],
      remaining: [...coordinates],
      progress: 0,
    }
  }

  if (clamped >= 1) {
    const prev = coordinates[coordinates.length - 2]!
    const last = coordinates[coordinates.length - 1]!
    return {
      point: last,
      headingDeg: computeHeadingDeg(prev, last),
      traveled: [...coordinates],
      remaining: [last],
      progress: 1,
    }
  }

  let totalLen = 0
  const segLens: number[] = []
  for (let i = 1; i < coordinates.length; i += 1) {
    const prev = coordinates[i - 1]!
    const curr = coordinates[i]!
    const dist = Math.hypot(curr[0] - prev[0], curr[1] - prev[1])
    segLens.push(dist)
    totalLen += dist
  }

  if (totalLen === 0) {
    const first = coordinates[0]!
    return {
      point: first,
      headingDeg: 0,
      traveled: [first],
      remaining: [first],
      progress: clamped,
    }
  }

  const target = clamped * totalLen
  let acc = 0
  for (let i = 0; i < segLens.length; i += 1) {
    const seg = segLens[i]!
    if (acc + seg >= target) {
      const t = seg === 0 ? 0 : (target - acc) / seg
      const a = coordinates[i]!
      const b = coordinates[i + 1]!
      const point: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      const traveled: [number, number][] = [...coordinates.slice(0, i + 1), point]
      const remaining: [number, number][] = [point, ...coordinates.slice(i + 1)]
      return {
        point,
        headingDeg: computeHeadingDeg(a, b),
        traveled,
        remaining,
        progress: clamped,
      }
    }
    acc += seg
  }

  const prev = coordinates[coordinates.length - 2]!
  const last = coordinates[coordinates.length - 1]!
  return {
    point: last,
    headingDeg: computeHeadingDeg(prev, last),
    traveled: [...coordinates],
    remaining: [last],
    progress: 1,
  }
}

export function snapPointToPath(
  coordinates: [number, number][],
  gpsPoint: [number, number],
): number {
  if (coordinates.length < 2) return 0

  let totalLen = 0
  const segLens: number[] = []
  for (let i = 1; i < coordinates.length; i += 1) {
    const prev = coordinates[i - 1]!
    const curr = coordinates[i]!
    const dist = Math.hypot(curr[0] - prev[0], curr[1] - prev[1])
    segLens.push(dist)
    totalLen += dist
  }
  if (totalLen === 0) return 0

  let bestDistSq = Number.POSITIVE_INFINITY
  let bestAlong = 0
  let acc = 0

  for (let i = 0; i < segLens.length; i += 1) {
    const a = coordinates[i]!
    const b = coordinates[i + 1]!
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const segLenSq = dx * dx + dy * dy
    const seg = segLens[i]!
    const t =
      segLenSq === 0
        ? 0
        : Math.max(0, Math.min(1, ((gpsPoint[0] - a[0]) * dx + (gpsPoint[1] - a[1]) * dy) / segLenSq))
    const projLat = a[0] + dx * t
    const projLng = a[1] + dy * t
    const distSq = (gpsPoint[0] - projLat) ** 2 + (gpsPoint[1] - projLng) ** 2
    if (distSq < bestDistSq) {
      bestDistSq = distSq
      bestAlong = acc + seg * t
    }
    acc += seg
  }

  return Math.max(0, Math.min(1, bestAlong / totalLen))
}


