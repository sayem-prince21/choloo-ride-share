import { Logger } from '@nestjs/common'
import type { BreakerOptions } from '../../infrastructure/resilience/circuit-breaker.js'
import type { BreakerRegistry } from '../../infrastructure/resilience/breaker-registry.js'
import { AllProvidersFailedError, failover } from '../../infrastructure/resilience/failover.js'
import type { SmsGateway, SmsSender } from './sms-sender.js'
import { SmsUnavailableError } from './sms-sender.js'

/**
 * Sends through the first gateway that works, in priority order. Each gateway has its own
 * circuit breaker, so once the main gateway is down, codes go straight to the backup
 * instead of every rider waiting for a timeout first.
 */
export class FailoverSmsSender implements SmsSender {
  private readonly logger = new Logger('SMS')

  constructor(
    private readonly gateways: SmsGateway[],
    private readonly breakers: BreakerRegistry,
    private readonly breakerOptions: BreakerOptions,
  ) {
    if (gateways.length === 0) throw new Error('FailoverSmsSender needs at least one gateway')
  }

  async send(phone: string, message: string): Promise<void> {
    try {
      const result = await failover(
        this.gateways.map((gateway) => ({
          name: gateway.name,
          breaker: this.breakers.get(`sms:${gateway.name}`, this.breakerOptions),
          run: () => gateway.send(phone, message),
        })),
      )
      if (result.skipped.length > 0) {
        this.logger.warn(
          `SMS went through ${result.provider} after: ${result.skipped.map((s) => `${s.provider} (${s.reason})`).join(', ')}`,
        )
      }
    } catch (error) {
      if (error instanceof AllProvidersFailedError) throw new SmsUnavailableError(error.message)
      throw error
    }
  }
}
