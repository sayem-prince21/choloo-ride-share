import type { DriverLocationUpdate, GpsFlagKind } from '@choloo/types'
import { haversineMeters } from '../../common/geo/haversine.js'

/** The last location we accepted from a driver. */
export interface Fix {
  lat: number
  lng: number
  /** ms since epoch, server clock (phone clocks in Dhaka are often wrong). */
  at: number
}

/** Bangladesh with a margin; the service area check is about other countries, not districts. */
export const BANGLADESH = { minLat: 20.5, maxLat: 26.7, minLng: 88.0, maxLng: 92.7 }
/**
 * Faster than any bike, car or CNG gets in Dhaka, with room for the expressway and for GPS
 * error. Above this between two pings, the phone "teleported".
 */
export const MAX_SPEED_KMH = 140
/** Jumps shorter than this are normal GPS wobble among tall buildings: never judged. */
export const JITTER_METERS = 300
/** After this long without a ping (phone off, no network), the next position is a fresh start. */
export const FIX_STALE_MS = 10 * 60_000
/**
 * Besides the last ping, each ping is also checked against an older "anchor" (renewed every
 * minute). Otherwise a fake GPS app could move the driver in 290 m hops, each one too
 * small to judge on its own.
 */
export const ANCHOR_EVERY_MS = 60_000

/** What we remember about a driver's recent positions. */
export interface FixHistory {
  last: Fix
  anchor: Fix
}

/** The history after accepting `fix`. */
export function nextHistory(history: FixHistory | null, fix: Fix): FixHistory {
  const keepAnchor = history && fix.at - history.anchor.at < ANCHOR_EVERY_MS
  return { last: fix, anchor: keepAnchor ? history.anchor : fix }
}

export interface GpsProblem {
  kind: Extract<GpsFlagKind, 'mock_location' | 'impossible_speed' | 'outside_service_area'>
  details: Record<string, number | string | boolean>
}

/** Judges one location ping. Returns null when it looks real. */
export function checkFix(
  update: DriverLocationUpdate,
  history: FixHistory | null,
  now: number,
): GpsProblem | null {
  if (update.mocked === true) return { kind: 'mock_location', details: { reportedByPhone: true } }
  const b = BANGLADESH
  if (
    update.lat < b.minLat ||
    update.lat > b.maxLat ||
    update.lng < b.minLng ||
    update.lng > b.maxLng
  ) {
    return {
      kind: 'outside_service_area',
      details: { lat: round(update.lat, 3), lng: round(update.lng, 3) },
    }
  }
  if (!history) return null
  for (const from of [history.last, history.anchor]) {
    const problem = tooFast(from, update, now)
    if (problem) return problem
  }
  return null
}

function tooFast(from: Fix, to: { lat: number; lng: number }, now: number): GpsProblem | null {
  if (now - from.at > FIX_STALE_MS) return null
  const meters = haversineMeters(from, to)
  if (meters <= JITTER_METERS) return null
  // At least one second, so two pings in the same instant don't divide by zero.
  const seconds = Math.max((now - from.at) / 1000, 1)
  const kmh = (meters / seconds) * 3.6
  if (kmh <= MAX_SPEED_KMH) return null
  return {
    kind: 'impossible_speed',
    details: { meters: Math.round(meters), seconds: round(seconds, 1), kmh: Math.round(kmh) },
  }
}

function round(value: number, digits: number): number {
  const f = 10 ** digits
  return Math.round(value * f) / f
}
