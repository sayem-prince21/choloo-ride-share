import type { OnModuleInit } from '@nestjs/common'
import { Inject, Injectable } from '@nestjs/common'
import type { Queue } from 'bullmq'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { Gauge } from 'prom-client'
import { DATABASE, ReplicaRouter } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { outboxEvents, sosAlerts } from '../../infrastructure/database/schema.js'
import { MetricsService } from '../../infrastructure/metrics/metrics.service.js'
import { MAX_ATTEMPTS } from '../../infrastructure/outbox/outbox.service.js'
import { BreakerRegistry } from '../../infrastructure/resilience/breaker-registry.js'
import { PUSH_QUEUE } from '../notifications/push-queue.js'
import { RealtimeService } from '../realtime/realtime.service.js'

/**
 * Gauges read at scrape time: the backlog and health numbers the alert rules watch
 * (infra/deploy/prometheus/alerts.yml).
 */
@Injectable()
export class MetricsCollector implements OnModuleInit {
  constructor(
    private readonly metrics: MetricsService,
    @Inject(DATABASE) private readonly db: Database,
    @Inject(PUSH_QUEUE) private readonly queue: Queue,
    private readonly replica: ReplicaRouter,
    private readonly breakers: BreakerRegistry,
    private readonly realtime: RealtimeService,
  ) {}

  onModuleInit(): void {
    const registers = [this.metrics.registry]
    const db = this.db
    const queue = this.queue
    const replica = this.replica
    const breakers = this.breakers
    const realtime = this.realtime

    new Gauge({
      name: 'choloo_outbox_events',
      help: 'Outbox events not yet delivered: pending (will retry) or dead (gave up)',
      labelNames: ['state'] as const,
      registers,
      async collect() {
        const [row] = await db
          .select({
            pending: sql<number>`count(*) FILTER (WHERE ${outboxEvents.attempts} < ${MAX_ATTEMPTS})::int`,
            dead: sql<number>`count(*) FILTER (WHERE ${outboxEvents.attempts} >= ${MAX_ATTEMPTS})::int`,
          })
          .from(outboxEvents)
          .where(isNull(outboxEvents.publishedAt))
        this.set({ state: 'pending' }, row?.pending ?? 0)
        this.set({ state: 'dead' }, row?.dead ?? 0)
      },
    })

    new Gauge({
      name: 'choloo_outbox_oldest_pending_seconds',
      help: 'Age of the oldest due outbox event (0 when none): a stuck relay shows up here',
      registers,
      async collect() {
        const [row] = await db
          .select({
            age: sql<
              number | null
            >`extract(epoch FROM now() - min(${outboxEvents.createdAt}))::int`,
          })
          .from(outboxEvents)
          .where(
            and(
              isNull(outboxEvents.publishedAt),
              sql`${outboxEvents.attempts} < ${MAX_ATTEMPTS}`,
              sql`${outboxEvents.availableAt} <= now()`,
            ),
          )
        this.set(row?.age ?? 0)
      },
    })

    new Gauge({
      name: 'choloo_sos_open',
      help: 'SOS alerts nobody has handled yet',
      registers,
      async collect() {
        const [row] = await db
          .select({ n: sql<number>`count(*)::int` })
          .from(sosAlerts)
          .where(eq(sosAlerts.status, 'open'))
        this.set(row?.n ?? 0)
      },
    })

    new Gauge({
      name: 'choloo_push_queue_jobs',
      help: 'Push notification jobs by state',
      labelNames: ['state'] as const,
      registers,
      async collect() {
        const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed')
        for (const [state, n] of Object.entries(counts)) this.set({ state }, n)
      },
    })

    new Gauge({
      name: 'choloo_breaker_open',
      help: '1 while this process skips an outside service (circuit open or trying again)',
      labelNames: ['name'] as const,
      registers,
      collect() {
        for (const b of breakers.local()) this.set({ name: b.name }, b.state === 'closed' ? 0 : 1)
      },
    })

    new Gauge({
      name: 'choloo_replica_healthy',
      help: '1 when reads go to the replica; 0 when it is down, too far behind, or not set up',
      registers,
      collect() {
        this.set(replica.state.healthy ? 1 : 0)
      },
    })

    new Gauge({
      name: 'choloo_replica_lag_seconds',
      help: 'How far the read replica is behind the primary (-1 when unknown)',
      registers,
      collect() {
        this.set(replica.state.lagSeconds ?? -1)
      },
    })

    new Gauge({
      name: 'choloo_socket_connections',
      help: 'Open realtime (Socket.IO) connections on this API copy',
      registers,
      collect() {
        this.set(realtime.connections)
      },
    })
  }
}
