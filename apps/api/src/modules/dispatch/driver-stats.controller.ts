import { Controller, Get } from '@nestjs/common'
import type { DriverStats } from '@choloo/types'
import { Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { DispatchService } from './dispatch.service.js'

@Controller('drivers/me')
export class DriverStatsController {
  constructor(private readonly dispatch: DispatchService) {}

  /** Acceptance and cancellation rates over the last 30 days. */
  @Get('stats')
  @Auth('driver')
  stats(@CurrentUser() driver: AuthUser): Promise<DriverStats> {
    return this.dispatch.statsFor(driver.id)
  }
}
