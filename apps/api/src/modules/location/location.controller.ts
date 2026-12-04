import { Body, Controller, Delete, HttpCode, HttpStatus, Put } from '@nestjs/common'
import { DriverLocationUpdateSchema } from '@choloo/types'
import type { DriverLocationUpdate } from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { LocationService } from './location.service.js'

// Later this moves to a WebSocket gateway; HTTP keeps the first version simple.
@Controller('drivers/me/location')
@Auth('driver')
export class LocationController {
  constructor(private readonly location: LocationService) {}

  /** Called every few seconds by the driver app while the driver is online. */
  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  async update(
    @CurrentUser() driver: AuthUser,
    @Body(new ZodValidationPipe(DriverLocationUpdateSchema)) update: DriverLocationUpdate,
  ): Promise<void> {
    await this.location.updateDriverLocation(driver.id, update)
  }

  /** The driver tapped "go offline". */
  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async goOffline(@CurrentUser() driver: AuthUser): Promise<void> {
    await this.location.goOffline(driver.id)
  }
}
