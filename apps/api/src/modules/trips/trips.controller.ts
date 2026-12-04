import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common'
import { RequestTripSchema } from '@choloo/types'
import type { RequestTripInput, Trip } from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { TripsService } from './trips.service.js'

@Controller('trips')
export class TripsController {
  constructor(private readonly trips: TripsService) {}

  @Post()
  @Auth('rider')
  request(
    @CurrentUser() rider: AuthUser,
    @Body(new ZodValidationPipe(RequestTripSchema)) input: RequestTripInput,
  ): Promise<Trip> {
    return this.trips.requestTrip(rider.id, input)
  }

  @Get(':id')
  @Auth()
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser): Promise<Trip> {
    return this.trips.getTrip(id, user)
  }

  @Post(':id/accept')
  @Auth('driver')
  accept(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() driver: AuthUser): Promise<Trip> {
    return this.trips.accept(id, driver)
  }

  @Post(':id/arrived')
  @Auth('driver')
  arrived(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() driver: AuthUser): Promise<Trip> {
    return this.trips.markDriverArrived(id, driver)
  }

  @Post(':id/start')
  @Auth('driver')
  start(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() driver: AuthUser): Promise<Trip> {
    return this.trips.start(id, driver)
  }

  @Post(':id/complete')
  @Auth('driver')
  complete(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() driver: AuthUser): Promise<Trip> {
    return this.trips.complete(id, driver)
  }

  @Post(':id/cancel')
  @Auth('rider', 'driver')
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser): Promise<Trip> {
    return this.trips.cancel(id, user)
  }
}
