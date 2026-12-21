import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '../../config/env.js'
import { BreakerRegistry } from '../../infrastructure/resilience/breaker-registry.js'
import { RetryablePushError } from './push-sender.js'
import type { PushMessage, PushSender, PushTicket } from './push-sender.js'

/** Sends through Expo's push service (https://docs.expo.dev/push-notifications/sending-notifications/). */
@Injectable()
export class ExpoPushSender implements PushSender {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly breakers: BreakerRegistry,
  ) {}

  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    const body = messages.map((message) => ({
      to: message.token,
      title: message.title,
      body: message.body,
      data: message.data,
      sound: 'default',
      priority: 'high',
      channelId: 'trips',
    }))
    const json = await this.post(this.config.get('EXPO_PUSH_URL', { infer: true }), body)
    const tickets = (
      json as { data?: { status: string; id?: string; details?: { error?: string } }[] }
    ).data
    if (!Array.isArray(tickets) || tickets.length !== messages.length) {
      throw new RetryablePushError('Expo answered without one ticket per message')
    }
    return tickets.map((ticket) =>
      ticket.status === 'ok' && ticket.id
        ? { status: 'ok', id: ticket.id }
        : { status: 'error', error: ticket.details?.error },
    )
  }

  async failedReceipts(ticketIds: string[]): Promise<Map<string, string>> {
    const json = await this.post(this.config.get('EXPO_RECEIPTS_URL', { infer: true }), {
      ids: ticketIds,
    })
    const receipts =
      (json as { data?: Record<string, { status: string; details?: { error?: string } }> }).data ??
      {}
    const failed = new Map<string, string>()
    for (const [id, receipt] of Object.entries(receipts)) {
      if (receipt.status === 'error') failed.set(id, receipt.details?.error ?? 'unknown')
    }
    return failed
  }

  /**
   * While Expo keeps failing, jobs stop calling it and wait in the queue until it may be
   * back (PushWorker), instead of each one spending 10 s on a timeout.
   */
  private async post(url: string, body: unknown): Promise<unknown> {
    const breaker = this.breakers.get('push:expo', {
      failureThreshold: this.config.get('BREAKER_FAILURE_THRESHOLD', { infer: true }),
      openMs: this.config.get('BREAKER_OPEN_SECONDS', { infer: true }) * 1000,
    })
    // Only Expo trouble counts; a request Expo refuses as malformed is our bug, not theirs.
    // While open this throws CircuitOpenError, which the worker turns into a delay.
    return breaker.run(
      () => this.postOnce(url, body),
      (error) => error instanceof RetryablePushError,
    )
  }

  private async postOnce(url: string, body: unknown): Promise<unknown> {
    const token = this.config.get('EXPO_ACCESS_TOKEN', { infer: true })
    let response: Response
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(token && { authorization: `Bearer ${token}` }),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      })
    } catch (error) {
      throw new RetryablePushError(
        `Expo unreachable: ${error instanceof Error ? error.message : error}`,
      )
    }
    // Rate limited or Expo trouble: worth trying again. Other errors are ours: don't.
    if (response.status === 429 || response.status >= 500) {
      throw new RetryablePushError(`Expo answered ${response.status}`)
    }
    if (!response.ok) throw new Error(`Expo refused the request (${response.status})`)
    return response.json()
  }
}
