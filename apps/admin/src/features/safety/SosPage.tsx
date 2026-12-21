import { SOS_STATUSES } from '@choloo/types'
import type { SosAlert, SosStatus } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { formatDateTime } from '../../shared/lib/format'
import { acknowledgeSos, listSos, resolveSos } from './api'
import { SOS_REFRESH_MS } from './useOpenSos'

const STATUS_LABELS: Record<SosStatus, string> = {
  open: 'Open',
  acknowledged: 'Being handled',
  resolved: 'Resolved',
}
const STATUS_STYLES: Record<SosStatus, string> = {
  open: 'bg-red-100 text-red-800',
  acknowledged: 'bg-amber-100 text-amber-800',
  resolved: 'bg-slate-100 text-slate-600',
}

/** The safety queue: SOS alerts from riders and drivers, newest first. */
export function SosPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const status = SOS_STATUSES.find((s) => s === searchParams.get('status'))
  const alerts = useQuery({
    queryKey: ['admin', 'sos', status ?? 'all'],
    queryFn: () => listSos(status),
    refetchInterval: SOS_REFRESH_MS,
  })

  return (
    <section className="space-y-4">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Safety</h1>
          <p className="text-sm text-slate-500">
            Call the person who pressed SOS first. If anyone is in danger, call 999.
          </p>
        </div>
        <select
          value={status ?? ''}
          onChange={(event) =>
            setSearchParams(event.target.value ? { status: event.target.value } : {})
          }
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          aria-label="Filter by status"
        >
          <option value="">All alerts</option>
          {SOS_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </header>

      {alerts.isPending ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : alerts.isError ? (
        <p className="text-sm text-red-600">{alerts.error.message}</p>
      ) : alerts.data.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          No alerts here.
        </p>
      ) : (
        <ul className="space-y-3">
          {alerts.data.map((alert) => (
            <AlertCard key={alert.id} alert={alert} />
          ))}
        </ul>
      )}
    </section>
  )
}

function AlertCard({ alert }: { alert: SosAlert }) {
  const queryClient = useQueryClient()
  const [resolving, setResolving] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string>()
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'sos'] })

  const acknowledge = useMutation({
    mutationFn: () => acknowledgeSos(alert.id),
    onSettled: refresh,
    onError: (err) => setError(err.message),
  })
  const resolve = useMutation({
    mutationFn: () => resolveSos(alert.id, note.trim()),
    onSuccess: () => setResolving(false),
    onSettled: refresh,
    onError: (err) => setError(err.message),
  })

  return (
    <li
      className={`rounded-xl border bg-white p-4 ${alert.status === 'open' ? 'border-red-300 ring-2 ring-red-100' : 'border-slate-200'}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[alert.status]}`}
            >
              {STATUS_LABELS[alert.status]}
            </span>
            <span className="text-sm text-slate-500">{formatDateTime(alert.createdAt)}</span>
          </div>
          <p className="font-medium text-slate-900">
            {alert.raisedBy.role === 'rider' ? 'Rider' : 'Driver'}{' '}
            {alert.raisedBy.name ?? 'without a name'} pressed SOS ·{' '}
            <a href={`tel:${alert.raisedBy.phone}`} className="text-emerald-700 underline">
              {alert.raisedBy.phone}
            </a>
          </p>
          {alert.otherParty && (
            <p className="text-sm text-slate-600">
              {alert.otherParty.role === 'rider' ? 'Rider' : 'Driver'}:{' '}
              {alert.otherParty.name ?? '—'} ·{' '}
              <a href={`tel:${alert.otherParty.phone}`} className="text-emerald-700 underline">
                {alert.otherParty.phone}
              </a>
            </p>
          )}
          <p className="text-sm text-slate-600">
            {alert.trip.pickup} → {alert.trip.dropoff} · trip {alert.trip.status}
            {alert.trip.vehiclePlate && ` · ${alert.trip.vehiclePlate}`}
          </p>
          <p className="space-x-3 text-sm">
            {alert.location ? (
              <MapLink point={alert.location} label="Where SOS was pressed" />
            ) : (
              <span className="text-slate-400">No location sent</span>
            )}
            {alert.driverPosition && <MapLink point={alert.driverPosition} label="Driver now" />}
          </p>
          {alert.resolutionNote && (
            <p className="text-sm text-slate-700">
              <span className="text-slate-500">Resolved: </span>
              {alert.resolutionNote}
            </p>
          )}
        </div>

        {alert.status !== 'resolved' && (
          <div className="flex flex-col items-end gap-2 text-sm">
            {alert.status === 'open' && (
              <button
                onClick={() => acknowledge.mutate()}
                disabled={acknowledge.isPending}
                className="rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700"
              >
                I'm handling this
              </button>
            )}
            {!resolving ? (
              <button
                onClick={() => setResolving(true)}
                className="text-slate-600 hover:text-slate-900"
              >
                Resolve…
              </button>
            ) : (
              <form
                className="flex w-80 flex-col gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (note.trim().length < 3) {
                    setError('Write what happened')
                    return
                  }
                  resolve.mutate()
                }}
              >
                <textarea
                  autoFocus
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value)
                    setError(undefined)
                  }}
                  rows={3}
                  placeholder="Called the rider; she is safe. Driver warned."
                  aria-label="What happened"
                  className="rounded-lg border border-slate-300 px-3 py-1.5"
                />
                <span className="space-x-3 text-right">
                  <button
                    type="submit"
                    disabled={resolve.isPending}
                    className="font-medium text-emerald-700"
                  >
                    Mark resolved
                  </button>
                  <button
                    type="button"
                    onClick={() => setResolving(false)}
                    className="text-slate-500"
                  >
                    Back
                  </button>
                </span>
              </form>
            )}
            {error && <p className="text-xs text-red-600">{error}</p>}
          </div>
        )}
      </div>
    </li>
  )
}

function MapLink({ point, label }: { point: { lat: number; lng: number }; label: string }) {
  return (
    <a
      href={`https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}`}
      target="_blank"
      rel="noreferrer"
      className="text-emerald-700 underline"
    >
      {label}
    </a>
  )
}
