import type { DeadOutboxEvent, FailedJob, SystemStatus } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { http } from '../../shared/api/http'
import { formatDateTime } from '../../shared/lib/format'

const REFRESH_MS = 10_000

/** Background work: is the push worker alive, is anything stuck, and fixing it. */
export function SystemPage() {
  const queryClient = useQueryClient()
  const status = useQuery({
    queryKey: ['admin', 'system'],
    queryFn: () => http<SystemStatus>('/admin/system/status'),
    refetchInterval: REFRESH_MS,
  })
  const jobs = useQuery({
    queryKey: ['admin', 'failed-jobs'],
    queryFn: () => http<FailedJob[]>('/admin/system/failed-jobs'),
    refetchInterval: REFRESH_MS,
  })
  const dead = useQuery({
    queryKey: ['admin', 'dead-events'],
    queryFn: () => http<DeadOutboxEvent[]>('/admin/system/dead-events'),
    refetchInterval: REFRESH_MS,
  })
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['admin'] })
  const act = useMutation({
    mutationFn: ({ path, method }: { path: string; method: 'POST' | 'DELETE' }) =>
      http<void>(path, { method }),
    onSettled: refresh,
  })

  const s = status.data
  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">System</h1>
        <p className="text-sm text-slate-500">
          Retry only after fixing the cause. Every retry and discard is in the audit log.
        </p>
      </header>

      {s && (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          <Card title="Push workers" warn={s.workers.length === 0}>
            {s.workers.length === 0 ? (
              <p className="text-red-600">No worker running: pushes are waiting.</p>
            ) : (
              s.workers.map((worker) => (
                <p key={worker.id}>
                  {worker.id} · seen {formatDateTime(worker.lastSeen)}
                </p>
              ))
            )}
          </Card>
          <Card title="Push queue" warn={s.pushQueue.failed > 0}>
            <p>
              {s.pushQueue.waiting} waiting · {s.pushQueue.active} sending · {s.pushQueue.delayed}{' '}
              later
            </p>
            <p className={s.pushQueue.failed > 0 ? 'font-medium text-red-600' : ''}>
              {s.pushQueue.failed} failed
            </p>
          </Card>
          <Card title="Outside services" warn={s.breakers.some((b) => b.state !== 'closed')}>
            {s.breakers.length === 0 ? (
              <p className="text-slate-500">Not used yet since the last restart.</p>
            ) : (
              s.breakers.map((b) => (
                <p key={b.name} className={b.state === 'closed' ? '' : 'text-red-600'}>
                  {b.name}:{' '}
                  {b.state === 'closed'
                    ? 'working'
                    : b.state === 'open'
                      ? 'down, skipped'
                      : 'trying again'}
                  {b.openIn > 0 && ` (${b.openIn} of ${b.processes} processes)`}
                  {b.state !== 'closed' && b.lastError && (
                    <span className="block text-xs text-slate-500">{b.lastError}</span>
                  )}
                </p>
              ))
            )}
          </Card>
          <Card
            title="Log partitions"
            warn={s.partitions.some((p) => p.monthsAhead < 1 || p.defaultRows > 0)}
          >
            {s.partitions.map((p) => (
              <p
                key={p.table}
                className={p.monthsAhead < 1 || p.defaultRows > 0 ? 'text-red-600' : ''}
              >
                {p.table}: {p.monthsAhead} months ready
                {p.defaultRows > 0 && ` · ${p.defaultRows} rows missed their month`}
              </p>
            ))}
          </Card>
          <Card title="Read replica" warn={s.replica.configured && !s.replica.healthy}>
            {!s.replica.configured ? (
              <p className="text-slate-500">Not set up: all reads use the primary.</p>
            ) : s.replica.healthy ? (
              <p>In use · {s.replica.lagSeconds ?? 0}s behind</p>
            ) : (
              <p className="text-red-600">
                Not used (lag {s.replica.lagSeconds ?? 'unknown'}s): reads go to the primary.
              </p>
            )}
          </Card>
          <Card
            title="Outbox"
            warn={s.outbox.dead > 0 || (s.outbox.oldestPendingSeconds ?? 0) > 60}
          >
            <p>
              {s.outbox.pending} to deliver
              {s.outbox.oldestPendingSeconds !== null &&
                ` · oldest ${s.outbox.oldestPendingSeconds}s`}
            </p>
            <p className={s.outbox.dead > 0 ? 'font-medium text-red-600' : ''}>
              {s.outbox.dead} dead
            </p>
          </Card>
        </div>
      )}

      <div className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">Failed push jobs</h2>
        {jobs.data?.length === 0 && <p className="text-sm text-slate-500">None.</p>}
        {jobs.data?.map((job) => (
          <Row
            key={job.id}
            title={`#${job.id} ${job.name} · ${job.messages} phones · ${job.attemptsMade} tries`}
            detail={job.failedReason}
            when={job.failedAt}
          >
            <button
              onClick={() =>
                act.mutate({ path: `/admin/system/failed-jobs/${job.id}/retry`, method: 'POST' })
              }
              className="font-medium text-emerald-700"
            >
              Retry
            </button>
            <button
              onClick={() =>
                act.mutate({ path: `/admin/system/failed-jobs/${job.id}`, method: 'DELETE' })
              }
              className="text-slate-500 hover:text-red-600"
            >
              Discard
            </button>
          </Row>
        ))}
      </div>

      <div className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">Dead outbox events</h2>
        {dead.data?.length === 0 && <p className="text-sm text-slate-500">None.</p>}
        {dead.data?.map((event) => (
          <Row
            key={event.id}
            title={`#${event.id} ${event.topic} · ${event.attempts} tries`}
            detail={event.lastError ?? ''}
            when={event.createdAt}
          >
            <button
              onClick={() =>
                act.mutate({ path: `/admin/system/dead-events/${event.id}/retry`, method: 'POST' })
              }
              className="font-medium text-emerald-700"
            >
              Retry
            </button>
          </Row>
        ))}
      </div>
      {act.error && <p className="text-sm text-red-600">{act.error.message}</p>}
    </section>
  )
}

function Card({
  title,
  warn,
  children,
}: {
  title: string
  warn: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={`space-y-1 rounded-xl border bg-white p-4 text-sm ${warn ? 'border-red-300' : 'border-slate-200'}`}
    >
      <h2 className="font-semibold text-slate-900">{title}</h2>
      {children}
    </div>
  )
}

function Row({
  title,
  detail,
  when,
  children,
}: {
  title: string
  detail: string
  when: string | null
  children: React.ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-sm">
      <div>
        <p className="font-medium text-slate-900">{title}</p>
        <p className="text-slate-600 [overflow-wrap:anywhere]">{detail}</p>
        {when && <p className="text-xs text-slate-400">{formatDateTime(when)}</p>}
      </div>
      <div className="flex shrink-0 gap-3">{children}</div>
    </div>
  )
}
