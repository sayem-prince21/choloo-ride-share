/** Health of background work, for the admin System page. */
export interface SystemStatus {
  pushQueue: { waiting: number; active: number; delayed: number; failed: number; completed: number }
  /** Worker processes seen in the last minute. */
  workers: { id: string; lastSeen: string }[]
  /** Monthly partitions of the big log tables: months ready ahead, rows that missed them. */
  partitions: { table: string; monthsAhead: number; defaultRows: number }[]
  /**
   * Outside services (SMS, maps, payments, push) by circuit breaker, across every API copy
   * and worker. `state` is the worst one seen; `openIn` says on how many processes.
   */
  breakers: {
    name: string
    state: 'closed' | 'open' | 'half_open'
    processes: number
    openIn: number
    lastError: string | null
    lastErrorAt: string | null
  }[]
  /** Read replica: is one set up, is it being used, how far behind is it. */
  replica: { configured: boolean; healthy: boolean; lagSeconds: number | null }
  outbox: {
    /** Events still to deliver (not dead). */
    pending: number
    /** Seconds the oldest of those has waited. */
    oldestPendingSeconds: number | null
    /** Events that gave up after 10 tries. */
    dead: number
  }
}

export interface FailedJob {
  id: string
  name: string
  failedReason: string
  attemptsMade: number
  failedAt: string | null
  /** How many phones the job was for. */
  messages: number
}

export interface DeadOutboxEvent {
  id: number
  topic: string
  aggregateId: string
  attempts: number
  lastError: string | null
  createdAt: string
}
