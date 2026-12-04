import { Controller, Get, Query } from '@nestjs/common'
import { ListTripsQuerySchema } from '@choloo/types'
import type { ListTripsQuery, Trip } from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { Auth } from '../auth/auth.decorators.js'
import { TripsService } from './trips.service.js'

@Controller('admin/trips')
@Auth('admin')
export class AdminTripsController {
  constructor(private readonly trips: TripsService) {}

  @Get()
  list(@Query(new ZodValidationPipe(ListTripsQuerySchema)) query: ListTripsQuery): Promise<Trip[]> {
    return this.trips.listRecent(query)
  }
}
