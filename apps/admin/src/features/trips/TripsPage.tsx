import { TRIP_STATUSES } from '@choloo/types'
import type { Trip, TripStatus, VehicleType } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { formatDateTime, formatKm, formatTaka } from '../../shared/lib/format'
import { useCan } from '../auth/useAdmin'
import { cancelTrip, listTrips, refundPayment } from './api'
import { TripStatusBadge } from './TripStatusBadge'

const REFRESH_EVERY_MS = 15_000
/** The trip state machine allows cancelling only before the ride starts. */
const CANCELLABLE: TripStatus[] = ['requested', 'accepted', 'driver_arrived']

const VEHICLE_LABELS: Record<VehicleType, string> = { bike: 'Bike', cng: 'CNG', car: 'Car' }

export function TripsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const status = parseStatus(searchParams.get('status'))

  const canCancel = useCan('trips.cancel')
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
                <th className="px-4 py-3 font-medium">Payment</th>
                {canCancel && <th className="px-4 py-3" />}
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
                  <td className="px-4 py-3">
                    <PaymentCell trip={trip} />
                  </td>
                  {canCancel && (
                    <td className="px-4 py-3 text-right">
                      {CANCELLABLE.includes(trip.status) && <CancelTrip trip={trip} />}
                    </td>
                  )}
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

/** Cancel with a required reason. The reason is saved in the audit log. */
function CancelTrip({ trip }: { trip: Trip }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()

  const cancel = useMutation({
    mutationFn: () => cancelTrip(trip.id, reason.trim()),
    onSuccess: () => {
      setOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'trips'] })
    },
    onError: (err) => setError(err.message),
  })

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="text-slate-500 hover:text-red-600">
        Cancel
      </button>
    )
  }
  return (
    <form
      className="flex min-w-72 flex-col items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (reason.trim().length < 3) {
          setError('Write a short reason')
          return
        }
        cancel.mutate()
      }}
    >
      <input
        autoFocus
        value={reason}
        onChange={(event) => {
          setReason(event.target.value)
          setError(undefined)
        }}
        placeholder="Rider called: booked by mistake"
        aria-label="Reason for cancelling"
        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
      <span className="space-x-3">
        <button
          type="submit"
          disabled={cancel.isPending}
          className="font-medium text-red-600 hover:text-red-700"
        >
          Cancel trip
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-slate-500">
          Keep
        </button>
      </span>
    </form>
  )
}

const PAID = ['captured', 'partially_refunded', 'refunded']

/** Method and state of the trip's payment; super admins can refund online payments. */
function PaymentCell({ trip }: { trip: Trip }) {
  const canRefund = useCan('payments.refund')
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [taka, setTaka] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()
  const payment = trip.payment

  const refund = useMutation({
    mutationFn: (input: { amountPoisha: number; reason: string }) =>
      refundPayment(payment?.id ?? '', input),
    onSuccess: () => {
      setOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'trips'] })
    },
    onError: (err) => setError(err.message),
  })

  if (!payment) return <span className="text-slate-400">{trip.paymentMethod}</span>
  const left = payment.amountPoisha - payment.refundedPoisha
  const refundable =
    canRefund && payment.method !== 'cash' && PAID.includes(payment.status) && left > 0

  return (
    <div className="space-y-1">
      <span>
        {payment.method} · {payment.status.replace('_', ' ')}
        {payment.refundedPoisha > 0 && ` (${formatTaka(payment.refundedPoisha)} back)`}
      </span>
      {refundable && !open && (
        <button
          onClick={() => setOpen(true)}
          className="block text-xs text-slate-500 hover:text-red-600"
        >
          Refund…
        </button>
      )}
      {open && (
        <form
          className="flex min-w-64 flex-col gap-1"
          onSubmit={(event) => {
            event.preventDefault()
            // Taka typed by a person → whole poisha, without floating point.
            const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(taka.trim())
            const amountPoisha = match
              ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
              : 0
            if (amountPoisha <= 0 || amountPoisha > left) {
              setError(`Enter an amount up to ${formatTaka(left)}`)
              return
            }
            if (reason.trim().length < 5) {
              setError('Write a short reason')
              return
            }
            refund.mutate({ amountPoisha, reason: reason.trim() })
          }}
        >
          <input
            value={taka}
            onChange={(event) => {
              setTaka(event.target.value)
              setError(undefined)
            }}
            placeholder={`Taka, up to ${left / 100}`}
            aria-label="Refund amount in taka"
            inputMode="decimal"
            className="rounded border border-slate-300 px-2 py-1 text-sm"
          />
          <input
            value={reason}
            onChange={(event) => {
              setReason(event.target.value)
              setError(undefined)
            }}
            placeholder="Reason (rider complaint, overcharge…)"
            aria-label="Refund reason"
            className="rounded border border-slate-300 px-2 py-1 text-sm"
          />
          {error && <span className="text-xs text-red-600">{error}</span>}
          <span className="space-x-3 text-sm">
            <button type="submit" disabled={refund.isPending} className="font-medium text-red-600">
              Refund
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-slate-500">
              Keep
            </button>
          </span>
        </form>
      )}
    </div>
  )
}
