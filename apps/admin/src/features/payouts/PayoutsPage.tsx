import { PAYOUT_STATUSES } from '@choloo/types'
import type { AdminPayoutRow, DriverBalanceRow, PayoutStatus } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { formatDateTime, formatTaka, parseTaka } from '../../shared/lib/format'
import { listBalances, listPayouts, markPaid, recordDeposit, rejectPayout } from './api'

const input = 'rounded-lg border border-slate-300 px-2 py-1 text-sm'
const STATUS_LABELS: Record<PayoutStatus, string> = {
  requested: 'Waiting',
  paid: 'Paid',
  rejected: 'Rejected',
}

/**
 * Money between Choloo and drivers. Send the bKash first, then record its TrxID here:
 * nothing on this page moves money by itself.
 */
export function PayoutsPage() {
  const [status, setStatus] = useState<PayoutStatus>('requested')
  const payouts = useQuery({
    queryKey: ['admin', 'payouts', status],
    queryFn: () => listPayouts(status),
  })
  const balances = useQuery({ queryKey: ['admin', 'driver-balances'], queryFn: listBalances })

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Driver payouts</h1>
        <p className="text-sm text-slate-500">
          Send the money by bKash first, then record the TrxID here. Each step is written to the
          audit log.
        </p>
      </header>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Payout requests</h2>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as PayoutStatus)}
            aria-label="Filter by status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {PAYOUT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        {payouts.isPending ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : payouts.isError ? (
          <p className="text-sm text-red-600">{payouts.error.message}</p>
        ) : payouts.data.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
            Nothing here.
          </p>
        ) : (
          <ul className="space-y-2">
            {payouts.data.map((row) => (
              <PayoutCard key={row.id} row={row} />
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">Driver balances</h2>
        <p className="text-sm text-slate-500">
          Positive: Choloo owes the driver. Negative: the driver owes commission from cash rides.
        </p>
        {balances.data && <BalanceTable rows={balances.data} />}
      </div>
    </section>
  )
}

function PayoutCard({ row }: { row: AdminPayoutRow }) {
  const queryClient = useQueryClient()
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string>()
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'payouts'] })
    void queryClient.invalidateQueries({ queryKey: ['admin', 'driver-balances'] })
  }
  const pay = useMutation({
    mutationFn: () => markPaid(row.id, reference.trim()),
    onSuccess: refresh,
    onError: (e) => setError(e.message),
  })
  const reject = useMutation({
    mutationFn: () => rejectPayout(row.id, note.trim()),
    onSuccess: refresh,
    onError: (e) => setError(e.message),
  })
  const short = row.driver.balancePoisha < row.amountPoisha

  return (
    <li className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-sm">
      <div className="space-y-1">
        <p className="text-lg font-semibold text-slate-900">{formatTaka(row.amountPoisha)}</p>
        <p>
          {row.driver.name ?? '—'} · {row.driver.phone} → bKash{' '}
          <span className="font-mono">{row.bkashNumber}</span>
        </p>
        <p className="text-slate-500">
          Asked {formatDateTime(row.createdAt)} · balance now{' '}
          <span className={short ? 'font-semibold text-red-600' : ''}>
            {formatTaka(row.driver.balancePoisha)}
          </span>
        </p>
        {row.reference && <p className="text-slate-500">TrxID {row.reference}</p>}
        {row.note && <p className="text-slate-500">Note: {row.note}</p>}
      </div>
      {row.status === 'requested' && (
        <div className="flex flex-col items-end gap-2">
          <div className="flex gap-2">
            <input
              className={`${input} font-mono`}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="bKash TrxID"
              aria-label="bKash TrxID"
            />
            <button
              onClick={() => pay.mutate()}
              disabled={pay.isPending || reference.trim().length < 4 || short}
              className="rounded-lg bg-emerald-600 px-3 py-1 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Mark paid
            </button>
          </div>
          <div className="flex gap-2">
            <input
              className={input}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Why not"
              aria-label="Reason for rejecting"
            />
            <button
              onClick={() => reject.mutate()}
              disabled={reject.isPending || note.trim().length < 3}
              className="text-slate-500 hover:text-red-600 disabled:opacity-50"
            >
              Reject
            </button>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      )}
    </li>
  )
}

function BalanceTable({ rows }: { rows: DriverBalanceRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
        All settled.
      </p>
    )
  }
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-slate-500">
          <tr>
            <th className="px-4 py-3 font-medium">Driver</th>
            <th className="px-4 py-3 font-medium">Balance</th>
            <th className="px-4 py-3 font-medium">Record a deposit</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row.driverId}>
              <td className="px-4 py-3">
                {row.name ?? '—'} · {row.phone}
              </td>
              <td
                className={`px-4 py-3 font-medium ${row.balancePoisha < 0 ? 'text-red-600' : 'text-emerald-700'}`}
              >
                {formatTaka(row.balancePoisha)}
              </td>
              <td className="px-4 py-3">{row.balancePoisha < 0 && <DepositForm row={row} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function DepositForm({ row }: { row: DriverBalanceRow }) {
  const queryClient = useQueryClient()
  const [taka, setTaka] = useState(String(-row.balancePoisha / 100))
  const [reference, setReference] = useState('')
  const [error, setError] = useState<string>()
  const save = useMutation({
    mutationFn: (amountPoisha: number) =>
      recordDeposit(
        row.driverId,
        amountPoisha,
        reference.trim(),
        `deposit-${row.driverId}-${Date.now().toString(36)}`,
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'driver-balances'] }),
    onError: (e) => setError(e.message),
  })
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        const amount = parseTaka(taka)
        if (!amount) return setError('Enter taka')
        save.mutate(amount)
      }}
    >
      <input
        className={`${input} w-24`}
        value={taka}
        onChange={(e) => setTaka(e.target.value)}
        aria-label="Taka received"
      />
      <input
        className={`${input} w-32 font-mono`}
        value={reference}
        onChange={(e) => setReference(e.target.value)}
        placeholder="TrxID"
        aria-label="bKash TrxID"
      />
      <button
        type="submit"
        disabled={save.isPending || reference.trim().length < 4}
        className="font-medium text-emerald-700 disabled:opacity-50"
      >
        Save
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </form>
  )
}
