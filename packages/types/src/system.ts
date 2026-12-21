/** Health of background work, for the admin System page. */
export interface SystemStatus {
  pushQueue: { waiting: number; active: number; delayed: number; failed: number; completed: number }
  /** Worker processes seen in the last minute. */
  workers: { id: string; lastSeen: string }[]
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
