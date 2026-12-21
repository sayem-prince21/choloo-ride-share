/** Missed offers in a row before the driver is taken offline. */
export const MISSED_OFFERS_LIMIT = 3
/** Keep looking for a driver for this long after the request. */
export const REDISPATCH_FOR_MS = 10 * 60 * 1000
/** Wait this long before looking again when nobody is nearby. */
export const RETRY_WHEN_EMPTY_MS = 20 * 1000

/** Dhaka traffic: about 15 km/h, i.e. 250 m a minute. At least one minute. */
export function pickupEtaMinutes(distanceMeters: number): number {
  return Math.max(1, Math.ceil(distanceMeters / 250))
}

/** What the driver keeps: fare minus commission (commission rounded half up). */
export function driverEarnings(farePoisha: number, commissionBps: number): number {
  return farePoisha - Math.floor((farePoisha * commissionBps + 5_000) / 10_000)
}
