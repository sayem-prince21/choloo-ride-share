import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common'
import {
  MyTripsQuerySchema,
  QuoteTripSchema,
  RateTripSchema,
  RequestTripSchema,
  StartTripSchema,
} from '@choloo/types'
import type {
  MyTripsQuery,
  QuoteTripInput,
  RateTripInput,
  RequestTripInput,
  StartTripInput,
  Trip,
  TripOffer,
  TripQuote,
} from '@choloo/types'
import { Idempotent } from '../../common/idempotency/idempotency.interceptor.js'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { TripsService } from './trips.service.js'

@Controller('trips')
export class TripsController {
  constructor(private readonly trips: TripsService) {}

  /** The fare before booking, a promo code's discount, and the rider's credit. */
  @Post('quote')
  @Auth('rider')
  @HttpCode(HttpStatus.OK)
  quote(
    @CurrentUser() rider: AuthUser,
    @Body(new ZodValidationPipe(QuoteTripSchema)) input: QuoteTripInput,
  ): Promise<TripQuote> {
    return this.trips.quote(rider, input)
  }

  @Post()
  @Auth('rider')
  /** Retried bookings (same Idempotency-Key) return the first trip, never a second one. */
  @Idempotent()
  request(
    @CurrentUser() rider: AuthUser,
    @Body(new ZodValidationPipe(RequestTripSchema)) input: RequestTripInput,
  ): Promise<Trip> {
    return this.trips.requestTrip(rider.id, input)
  }

  /** Ride history of the signed-in rider or driver. */
  @Get('me')
  @Auth('rider', 'driver')
  mine(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(MyTripsQuerySchema)) query: MyTripsQuery,
  ): Promise<Trip[]> {
    return this.trips.listMine(user, query)
  }

  /** The trip in progress, or null. Apps call this on start-up to resume. */
  @Get('active')
  @Auth('rider', 'driver')
  active(@CurrentUser() user: AuthUser): Promise<Trip | null> {
    return this.trips.findActive(user)
  }

  /** Open ride requests near the signed-in driver. */
  @Get('offers')
  @Auth('driver')
  offers(@CurrentUser() driver: AuthUser): Promise<TripOffer[]> {
    return this.trips.listOffers(driver)
  }

  @Post(':id/rating')
  @Auth('rider')
  rate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() rider: AuthUser,
    @Body(new ZodValidationPipe(RateTripSchema)) input: RateTripInput,
  ): Promise<Trip> {
    return this.trips.rate(id, rider, input)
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
  start(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() driver: AuthUser,
    @Body(new ZodValidationPipe(StartTripSchema)) input: StartTripInput,
  ): Promise<Trip> {
    return this.trips.start(id, driver, input.pin)
  }

  /** During the ride: the driver reached stop `position` (1, 2, 3…), in order. */
  @Post(':id/stops/:position/arrived')
  @Auth('driver')
  stopArrived(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('position', new ParseIntPipe()) position: number,
    @CurrentUser() driver: AuthUser,
  ): Promise<Trip> {
    return this.trips.stopArrived(id, driver, position)
  }

  /** The driver turns an offer down. */
  @Post(':id/reject')
  @Auth('driver')
  @HttpCode(HttpStatus.NO_CONTENT)
  reject(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() driver: AuthUser): Promise<void> {
    return this.trips.reject(id, driver)
  }

  /** The rider's pickup PIN (also pushed live when a driver accepts). */
  @Get(':id/pickup-pin')
  @Auth('rider')
  pickupPin(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() rider: AuthUser,
  ): Promise<{ pin: string }> {
    return this.trips.pickupPin(id, rider)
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
