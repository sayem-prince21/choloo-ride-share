import { TICKET_STATUSES } from '@choloo/types'
import type { TicketStatus } from '@choloo/types'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { formatDateTime } from '../../shared/lib/format'
import { listTickets } from './api'
import { CATEGORY_LABELS, PRIORITY_STYLES, STATUS_LABELS } from './labels'

const ASSIGNED = { me: 'Mine', unassigned: 'Unassigned' } as const

/** Support's ticket queue: urgent first, then the longest waiting. */
export function TicketsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const status = TICKET_STATUSES.find((s) => s === searchParams.get('status'))
  const assigned = (['me', 'unassigned'] as const).find((a) => a === searchParams.get('assigned'))
  const tickets = useQuery({
    queryKey: ['admin', 'tickets', status, assigned],
    queryFn: () => listTickets({ status, assigned }),
    refetchInterval: 15_000,
  })
  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next)
  }

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-slate-900">Tickets</h1>
        <div className="flex gap-2">
          <select
            value={assigned ?? ''}
            onChange={(event) => setFilter('assigned', event.target.value)}
            aria-label="Filter by owner"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Everyone's</option>
            {Object.entries(ASSIGNED).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={status ?? ''}
            onChange={(event) => setFilter('status', event.target.value)}
            aria-label="Filter by status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            {TICKET_STATUSES.map((s: TicketStatus) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </header>

      {tickets.isPending ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : tickets.isError ? (
        <p className="text-sm text-red-600">{tickets.error.message}</p>
      ) : tickets.data.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          No tickets here.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Ticket</th>
                <th className="px-4 py-3 font-medium">Kind</th>
                <th className="px-4 py-3 font-medium">From</th>
                <th className="px-4 py-3 font-medium">Opened</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Owner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tickets.data.map((ticket) => (
                <tr key={ticket.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link
                      to={`/tickets/${ticket.id}`}
                      className="font-medium text-emerald-700 hover:underline"
                    >
                      {ticket.code}
                    </Link>
                    <span
                      className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${PRIORITY_STYLES[ticket.priority]}`}
                    >
                      {ticket.priority}
                    </span>
                    <p className="max-w-80 truncate text-slate-500">{ticket.description}</p>
                  </td>
                  <td className="px-4 py-3">{CATEGORY_LABELS[ticket.category]}</td>
                  <td className="px-4 py-3">
                    {ticket.openedBy.role === 'driver' ? 'Driver' : 'Rider'}{' '}
                    {ticket.openedBy.name ?? ticket.openedBy.phone}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatDateTime(ticket.createdAt)}
                  </td>
                  <td className="px-4 py-3">{STATUS_LABELS[ticket.status]}</td>
                  <td className="px-4 py-3 text-slate-500">{ticket.assignedTo?.name ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
