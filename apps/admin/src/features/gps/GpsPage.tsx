import type { GpsFlag, GpsFlagKind, GpsHold } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useCan } from '../auth/useAdmin'
import { http } from '../../shared/api/http'
import { formatDateTime } from '../../shared/lib/format'

const HOLDS = ['admin', 'gps-holds']
const FLAGS = ['admin', 'gps-flags']

const KIND_LABELS: Record<GpsFlagKind, string> = {
  mock_location: 'Fake GPS app',
  impossible_speed: 'Impossible jump',
  outside_service_area: 'Outside Bangladesh',
  arrived_far: '"Arrived" far from pickup',
  no_movement: 'Ride without moving',
}

function describe(flag: GpsFlag): string {
  const d = flag.details
  switch (flag.kind) {
    case 'impossible_speed':
      return `${d['meters']} m in ${d['seconds']} s (${d['kmh']} km/h)`
    case 'arrived_far':
      return `${d['meters']} m from the pickup`
    case 'no_movement':
      return `moved ${d['movedMeters']} m of a ${d['routeMeters']} m ride (${d['pings']} pings)`
    case 'outside_service_area':
      return `${d['lat']}, ${d['lng']}`
    default:
      return 'reported by the phone'
  }
}

/** Drivers held for fake GPS, and every suspicious location for review. */
export function GpsPage() {
  const holds = useQuery({ queryKey: HOLDS, queryFn: () => http<GpsHold[]>('/admin/gps-holds') })
  const flags = useQuery({ queryKey: FLAGS, queryFn: () => http<GpsFlag[]>('/admin/gps-flags') })

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">GPS checks</h1>
        <p className="text-sm text-slate-500">
          Fake GPS app, impossible jumps and positions outside Bangladesh are refused; five in a day
          keep the driver offline until someone here releases them. "Arrived far" and "ride without
          moving" are only for review.
        </p>
      </header>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 font-medium text-slate-900">On hold</h2>
        {holds.data?.length === 0 && <p className="text-sm text-slate-500">Nobody is on hold.</p>}
        <ul className="divide-y divide-slate-100">
          {holds.data?.map((hold) => (
            <HoldRow key={hold.driver.id} hold={hold} />
          ))}
        </ul>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">When</th>
              <th className="px-4 py-3 font-medium">Driver</th>
              <th className="px-4 py-3 font-medium">What</th>
              <th className="px-4 py-3 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {flags.data?.map((flag) => (
              <tr key={flag.id}>
                <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(flag.createdAt)}</td>
                <td className="px-4 py-3">
                  {flag.driver.name ?? '—'}
                  <p className="text-xs text-slate-500">{flag.driver.phone}</p>
                </td>
                <td className="px-4 py-3">{KIND_LABELS[flag.kind]}</td>
                <td className="px-4 py-3 text-slate-600">
                  {describe(flag)}
                  {flag.tripId && <p className="text-xs text-slate-400">trip {flag.tripId}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {flags.data?.length === 0 && (
          <p className="px-4 py-6 text-sm text-slate-500">No suspicious locations.</p>
        )}
      </div>
    </section>
  )
}

function HoldRow({ hold }: { hold: GpsHold }) {
  const queryClient = useQueryClient()
  const canRelease = useCan('drivers.gps_release')
  const [note, setNote] = useState('')
  const release = useMutation({
    mutationFn: () =>
      http<void>(`/admin/drivers/${hold.driver.id}/gps-hold/release`, {
        method: 'POST',
        body: JSON.stringify({ note }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: HOLDS }),
  })
  const counts = Object.entries(hold.flags)
    .map(([kind, n]) => `${KIND_LABELS[kind as GpsFlagKind]} ×${n}`)
    .join(', ')

  return (
    <li className="flex flex-wrap items-center gap-3 py-3 text-sm">
      <div className="min-w-48">
        <p className="font-medium text-slate-900">{hold.driver.name ?? hold.driver.phone}</p>
        <p className="text-xs text-slate-500">
          {hold.driver.phone} · since {formatDateTime(hold.since)}
        </p>
      </div>
      <p className="flex-1 text-slate-600">{counts || 'no flags in 7 days'}</p>
      {canRelease && (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            release.mutate()
          }}
        >
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="What did you check?"
            className="w-64 rounded-lg border border-slate-300 px-3 py-1.5"
          />
          <button
            disabled={note.trim().length < 5 || release.isPending}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white disabled:opacity-50"
          >
            Release
          </button>
        </form>
      )}
      {release.error && <p className="w-full text-red-600">{release.error.message}</p>}
    </li>
  )
}
