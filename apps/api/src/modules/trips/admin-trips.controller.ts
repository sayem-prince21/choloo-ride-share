import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common'
import { AdminCancelTripSchema, ListTripsQuerySchema } from '@choloo/types'
import type { AdminCancelTripInput, ListTripsQuery, Trip } from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { TripsService } from './trips.service.js'

@Controller('admin/trips')
export class AdminTripsController {
  constructor(private readonly trips: TripsService) {}

  @Get()
  @AdminOnly('trips.view')
  list(@Query(new ZodValidationPipe(ListTripsQuerySchema)) query: ListTripsQuery): Promise<Trip[]> {
    return this.trips.listRecent(query)
  }

  /** Support stops a trip, e.g. when a rider calls in. The reason goes in the audit log. */
  @Post(':id/cancel')
  @AdminOnly('trips.cancel')
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(AdminCancelTripSchema)) input: AdminCancelTripInput,
  ): Promise<Trip> {
    return this.trips.adminCancel(id, admin, input.reason)
  }
}
