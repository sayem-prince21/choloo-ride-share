import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common'
import { ScheduleRideSchema } from '@choloo/types'
import type { ScheduleRideInput, ScheduledRide } from '@choloo/types'
import { Idempotent } from '../../common/idempotency/idempotency.interceptor.js'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { ScheduledRidesService } from './scheduled-rides.service.js'

@Controller('scheduled-rides')
@Auth('rider')
export class ScheduledRidesController {
  constructor(private readonly scheduled: ScheduledRidesService) {}

  @Post()
  @Idempotent()
  schedule(
    @CurrentUser() rider: AuthUser,
    @Body(new ZodValidationPipe(ScheduleRideSchema)) input: ScheduleRideInput,
  ): Promise<ScheduledRide> {
    return this.scheduled.schedule(rider, input)
  }

  @Get()
  list(@CurrentUser() rider: AuthUser): Promise<ScheduledRide[]> {
    return this.scheduled.list(rider)
  }

  @Delete(':id')
  cancel(
    @CurrentUser() rider: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ScheduledRide> {
    return this.scheduled.cancel(rider, id)
  }
}
