import { TRIP_STATUSES } from '@choloo/types'
import type { TripStatus, VehicleType } from '@choloo/types'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'
import { formatDateTime, formatKm, formatTaka } from '../../shared/lib/format'
import { listTrips } from './api'
import { TripStatusBadge } from './TripStatusBadge'

const REFRESH_EVERY_MS = 15_000

const VEHICLE_LABELS: Record<VehicleType, string> = { bike: 'Bike', cng: 'CNG', car: 'Car' }

export function TripsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const status = parseStatus(searchParams.get('status'))

  const trips = useQuery({
    queryKey: ['admin', 'trips', status],
    queryFn: () => listTrips({ status }),
    refetchInterval: REFRESH_EVERY_MS,
  })

  return (
    <section className="space-y-4">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-slate-900">Trips</h1>
        <select
          aria-label="Filter by status"
          value={status ?? ''}
          onChange={(event) =>
            setSearchParams(event.target.value ? { status: event.target.value } : {})
          }
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {TRIP_STATUSES.map((value) => (
            <option key={value} value={value}>
              {value.replace('_', ' ')}
            </option>
          ))}
        </select>
      </header>

      {trips.isPending && <p className="text-slate-500">Loading trips…</p>}
      {trips.isError && <p className="text-red-600">Could not load trips: {trips.error.message}</p>}
      {trips.data?.length === 0 && <p className="text-slate-500">No trips yet.</p>}

      {trips.data && trips.data.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Requested</th>
                <th className="px-4 py-3 font-medium">From → To</th>
                <th className="px-4 py-3 font-medium">Vehicle</th>
                <th className="px-4 py-3 font-medium">Distance</th>
                <th className="px-4 py-3 font-medium">Fare</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {trips.data.map((trip) => (
                <tr key={trip.id}>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatDateTime(trip.requestedAt)}
                  </td>
                  <td className="px-4 py-3">
                    {trip.pickup.address} → {trip.dropoff.address}
                  </td>
                  <td className="px-4 py-3">{VEHICLE_LABELS[trip.vehicleType]}</td>
                  <td className="px-4 py-3">{formatKm(trip.distanceMeters)}</td>
                  <td className="px-4 py-3">{formatTaka(trip.quotedFare)}</td>
                  <td className="px-4 py-3">
                    <TripStatusBadge status={trip.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function parseStatus(value: string | null): TripStatus | undefined {
  return TRIP_STATUSES.find((status) => status === value)
}
