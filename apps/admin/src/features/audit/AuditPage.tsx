import type { AuditAction, AuditEntry } from '@choloo/types'
import { useInfiniteQuery } from '@tanstack/react-query'
import { http } from '../../shared/api/http'
import { ADMIN_ROLE_LABELS } from '../../shared/lib/admin-roles'
import { formatDateTime, formatTaka } from '../../shared/lib/format'

const PAGE_SIZE = 50

const ACTION_LABELS: Record<AuditAction, string> = {
  'team.added': 'Added to team',
  'team.role_changed': 'Changed role',
  'team.removed': 'Removed from team',
  'trip.cancelled': 'Cancelled trip',
  'driver.approved': 'Approved driver',
  'driver.rejected': 'Rejected driver',
  'driver.suspended': 'Suspended driver',
  'driver.reinstated': 'Reinstated driver',
  'payment.refunded': 'Refunded payment',
  'trip.messages_viewed': 'Read trip chat',
  'sos.acknowledged': 'Took an SOS alert',
  'sos.resolved': 'Resolved an SOS alert',
  'promo.created': 'Created a promo',
  'promo.deactivated': 'Turned off a promo',
  'credit.granted': 'Gave ride credit',
  'payout.paid': 'Paid a driver',
  'payout.rejected': 'Rejected a payout',
  'deposit.recorded': 'Recorded a driver deposit',
  'quest.created': 'Created a quest',
  'quest.deactivated': 'Turned off a quest',
  'job.retried': 'Retried a failed job',
  'job.discarded': 'Discarded a failed job',
  'outbox.retried': 'Retried a dead event',
  'driver.gps_hold_released': 'Released a GPS hold',
}

export function AuditPage() {
  const audit = useInfiniteQuery({
    queryKey: ['admin', 'audit'],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) })
      if (pageParam) params.set('before', pageParam)
      return http<AuditEntry[]>(`/admin/audit?${params}`)
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.length === PAGE_SIZE ? lastPage.at(-1)?.createdAt : undefined,
  })
  const entries = audit.data?.pages.flat() ?? []

  return (
    <section className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Audit log</h1>
        <p className="text-sm text-slate-500">
          Every change made from this panel, newest first. Entries can't be edited or deleted.
        </p>
      </header>

      {audit.isPending && <p className="text-slate-500">Loading…</p>}
      {audit.isError && (
        <p className="text-red-600">Could not load the log: {audit.error.message}</p>
      )}
      {audit.isSuccess && entries.length === 0 && (
        <p className="text-slate-500">No admin actions yet.</p>
      )}

      {entries.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium">Who</th>
                <th className="px-4 py-3 font-medium">What</th>
                <th className="px-4 py-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(entry.createdAt)}</td>
                  <td className="px-4 py-3">{entry.actor.name ?? entry.actor.phone}</td>
                  <td className="px-4 py-3">{ACTION_LABELS[entry.action]}</td>
                  <td className="px-4 py-3 text-slate-600">{describe(entry)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {audit.hasNextPage && (
        <button
          onClick={() => void audit.fetchNextPage()}
          disabled={audit.isFetchingNextPage}
          className="text-sm font-medium text-emerald-700 hover:text-emerald-800"
        >
          {audit.isFetchingNextPage ? 'Loading…' : 'Show older'}
        </button>
      )}
    </section>
  )
}

/** One readable line per entry, from the details the API stored. */
function describe(entry: AuditEntry): string {
  const d = entry.details
  const role = (value: unknown) =>
    typeof value === 'string' && value in ADMIN_ROLE_LABELS
      ? ADMIN_ROLE_LABELS[value as keyof typeof ADMIN_ROLE_LABELS]
      : String(value)
  switch (entry.action) {
    case 'team.added':
      return `${String(d['phone'])} as ${role(d['adminRole'])}`
    case 'team.role_changed':
      return `${String(d['phone'])}: ${role(d['from'])} → ${role(d['to'])}`
    case 'team.removed':
      return `${String(d['phone'])} (was ${role(d['adminRole'])})`
    case 'driver.approved':
    case 'driver.reinstated':
      return `Driver ${entry.targetId.slice(0, 8)}`
    case 'driver.rejected':
    case 'driver.suspended':
      return `Driver ${entry.targetId.slice(0, 8)} — "${String(d['reason'])}"`
    case 'payment.refunded':
      return `${formatTaka(Number(d['amountPoisha']))} — "${String(d['reason'])}"`
    case 'promo.created':
    case 'promo.deactivated':
      return String(d['code'])
    case 'job.retried':
    case 'job.discarded':
      return `Job #${entry.targetId} (${String(d['name'])})`
    case 'outbox.retried':
      return `Event #${entry.targetId} (${String(d['topic'])})`
    case 'driver.gps_hold_released':
      return `Driver ${entry.targetId}: ${String(d['note'])}`
    case 'quest.created':
    case 'quest.deactivated':
      return String(d['title'])
    case 'payout.paid':
      return `${formatTaka(Number(d['amountPoisha']))} · TrxID ${String(d['reference'])}`
    case 'payout.rejected':
      return `"${String(d['note'])}"`
    case 'deposit.recorded':
      return `${formatTaka(Number(d['amountPoisha']))} · TrxID ${String(d['reference'])}`
    case 'credit.granted':
      return `${formatTaka(Number(d['amountPoisha']))} to ${String(d['phone'])} — "${String(d['reason'])}"`
    case 'sos.acknowledged':
      return `Alert ${entry.targetId.slice(0, 8)}`
    case 'sos.resolved':
      return `Alert ${entry.targetId.slice(0, 8)} — "${String(d['note'])}"`
    case 'trip.messages_viewed':
      return `Trip ${entry.targetId.slice(0, 8)}`
    case 'trip.cancelled':
      return `Trip ${entry.targetId.slice(0, 8)} — "${String(d['reason'])}"`
  }
}
