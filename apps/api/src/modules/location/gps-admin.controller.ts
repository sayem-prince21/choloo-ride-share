import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common'
import { ReleaseGpsHoldSchema } from '@choloo/types'
import type { GpsFlag, GpsHold, ReleaseGpsHoldInput } from '@choloo/types'
import { z } from 'zod'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { GpsFlagsService } from './gps-flags.service.js'

const FlagsQuerySchema = z.object({ driverId: z.uuid().optional() })

@Controller('admin')
export class GpsAdminController {
  constructor(private readonly gps: GpsFlagsService) {}

  /** Latest 200 suspicious locations, or one driver's. */
  @Get('gps-flags')
  @AdminOnly('drivers.view')
  flags(
    @Query(new ZodValidationPipe(FlagsQuerySchema)) query: z.infer<typeof FlagsQuerySchema>,
  ): Promise<GpsFlag[]> {
    return this.gps.listFlags(query.driverId)
  }

  /** Drivers kept offline for fake GPS. */
  @Get('gps-holds')
  @AdminOnly('drivers.view')
  holds(): Promise<GpsHold[]> {
    return this.gps.listHolds()
  }

  @Post('drivers/:id/gps-hold/release')
  @AdminOnly('drivers.gps_release')
  @HttpCode(HttpStatus.NO_CONTENT)
  release(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(ReleaseGpsHoldSchema)) input: ReleaseGpsHoldInput,
  ): Promise<void> {
    return this.gps.release(admin, id, input)
  }
}
