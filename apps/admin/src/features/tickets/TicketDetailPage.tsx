import { TICKET_STATUSES } from '@choloo/types'
import type { AdminTicket, TicketMessage, TicketStatus } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { formatDateTime } from '../../shared/lib/format'
import { useSession } from '../auth/session'
import { assignTicket, getTicket, replyTicket, setTicketStatus } from './api'
import { CATEGORY_LABELS, PRIORITY_STYLES, STATUS_LABELS } from './labels'

export function TicketDetailPage() {
  const { id = '' } = useParams()
  const queryClient = useQueryClient()
  const me = useSession((state) => state.session?.user)
  const key = ['admin', 'ticket', id]
  const ticket = useQuery({ queryKey: key, queryFn: () => getTicket(id), refetchInterval: 15_000 })
  const [error, setError] = useState<string>()
  const onDone = {
    onSuccess: (updated: AdminTicket) => {
      queryClient.setQueryData(key, updated)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'tickets'] })
    },
    onError: (err: Error) => setError(err.message),
  }
  const status = useMutation({
    mutationFn: (next: TicketStatus) => setTicketStatus(id, next),
    ...onDone,
  })
  const assign = useMutation({
    mutationFn: (adminId?: string | null) => assignTicket(id, adminId),
    ...onDone,
  })

  if (ticket.isPending) return <p className="text-sm text-slate-500">Loading…</p>
  if (ticket.isError) return <p className="text-sm text-red-600">{ticket.error.message}</p>
  const t = ticket.data
  const closed = t.status === 'closed'

  return (
    <section className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-4">
        <Link to="/tickets" className="text-sm text-slate-500 hover:text-slate-800">
          ← All tickets
        </Link>
        <header className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900">
            {t.code} · {CATEGORY_LABELS[t.category]}
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${PRIORITY_STYLES[t.priority]}`}
            >
              {t.priority}
            </span>
          </h1>
          <p className="text-sm text-slate-500">Opened {formatDateTime(t.createdAt)}</p>
        </header>

        <ol className="space-y-3">
          <li className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-400">
              {t.openedBy.role === 'driver' ? 'Driver' : 'Rider'} · {formatDateTime(t.createdAt)}
            </p>
            {t.itemDescription && (
              <p className="font-medium text-slate-900">Lost: {t.itemDescription}</p>
            )}
            <p className="whitespace-pre-wrap text-slate-800 [overflow-wrap:anywhere]">
              {t.description}
            </p>
          </li>
          {t.messages.map((message) => (
            <MessageLine key={message.id} message={message} />
          ))}
        </ol>

        {closed ? (
          <p className="text-sm text-slate-500">This ticket is closed.</p>
        ) : (
          <ReplyBox ticketId={id} onSent={onDone.onSuccess} />
        )}
      </div>

      <aside className="space-y-4 text-sm">
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <label className="block text-slate-500" htmlFor="ticket-status">
            Status
          </label>
          <select
            id="ticket-status"
            value={t.status}
            disabled={closed || status.isPending}
            onChange={(event) => status.mutate(event.target.value as TicketStatus)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          >
            {TICKET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <p className="text-slate-500">Owner: {t.assignedTo?.name ?? 'nobody yet'}</p>
          {!closed && t.assignedTo?.id !== me?.id && (
            <button
              onClick={() => assign.mutate(undefined)}
              className="font-medium text-emerald-700"
            >
              Take this ticket
            </button>
          )}
          {!closed && t.assignedTo && (
            <button onClick={() => assign.mutate(null)} className="ml-3 text-slate-500">
              Unassign
            </button>
          )}
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>

        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <Person
            label={t.openedBy.role === 'driver' ? 'Driver (opened it)' : 'Rider (opened it)'}
            person={t.openedBy}
          />
          {t.otherParty && (
            <Person
              label={t.otherParty.role === 'driver' ? 'Driver' : 'Rider'}
              person={t.otherParty}
            />
          )}
        </div>

        {t.trip && (
          <div className="space-y-1 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-slate-500">Trip · {formatDateTime(t.trip.requestedAt)}</p>
            <p>
              {t.trip.pickup} → {t.trip.dropoff}
            </p>
          </div>
        )}
      </aside>
    </section>
  )
}

function Person({
  label,
  person,
}: {
  label: string
  person: { name: string | null; phone: string }
}) {
  return (
    <p>
      <span className="block text-slate-500">{label}</span>
      {person.name ?? '—'} ·{' '}
      <a href={`tel:${person.phone}`} className="text-emerald-700 underline">
        {person.phone}
      </a>
    </p>
  )
}

function MessageLine({ message }: { message: TicketMessage }) {
  if (message.author === 'system') {
    return (
      <li className="text-center text-xs text-slate-400">
        {message.body} · {formatDateTime(message.createdAt)}
      </li>
    )
  }
  const style = message.internal
    ? 'border-amber-200 bg-amber-50'
    : message.author === 'support'
      ? 'border-emerald-200 bg-emerald-50'
      : 'border-slate-200 bg-white'
  const who = message.author === 'support' ? (message.authorName ?? 'Support') : 'User'
  return (
    <li className={`rounded-xl border p-4 ${style}`}>
      <p className="text-xs text-slate-500">
        {who}
        {message.internal && ' · internal note (user never sees this)'} ·{' '}
        {formatDateTime(message.createdAt)}
      </p>
      <p className="whitespace-pre-wrap text-slate-800 [overflow-wrap:anywhere]">{message.body}</p>
    </li>
  )
}

function ReplyBox({
  ticketId,
  onSent,
}: {
  ticketId: string
  onSent: (ticket: AdminTicket) => void
}) {
  const [body, setBody] = useState('')
  const [internal, setInternal] = useState(false)
  const send = useMutation({
    mutationFn: () => replyTicket(ticketId, body.trim(), internal),
    onSuccess: (ticket) => {
      setBody('')
      onSent(ticket)
    },
  })
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (body.trim()) send.mutate()
      }}
    >
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        rows={4}
        aria-label="Reply"
        placeholder={
          internal ? 'Note for the team only' : 'Reply to the user (they get a notification)'
        }
        className={`w-full rounded-lg border px-3 py-2 text-sm ${internal ? 'border-amber-300 bg-amber-50' : 'border-slate-300'}`}
      />
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={internal}
            onChange={(event) => setInternal(event.target.checked)}
          />
          Internal note
        </label>
        <button
          type="submit"
          disabled={send.isPending || !body.trim()}
          className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {internal ? 'Add note' : 'Send reply'}
        </button>
      </div>
      {send.error && <p className="text-xs text-red-600">{send.error.message}</p>}
    </form>
  )
}
