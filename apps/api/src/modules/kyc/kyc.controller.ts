import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common'
import {
  KycDecisionSchema,
  KycDocumentConfirmSchema,
  KycProfileSchema,
  KycUploadRequestSchema,
  KycVehicleSchema,
  ListDriversQuerySchema,
} from '@choloo/types'
import type {
  DriverListItem,
  KycDecisionInput,
  KycDocumentConfirmInput,
  KycOverview,
  KycProfileInput,
  KycUploadRequest,
  KycUploadTicket,
  KycVehicleInput,
  ListDriversQuery,
} from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly, Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { KycService } from './kyc.service.js'

/** The driver's own verification. */
@Controller('drivers/me')
export class DriverKycController {
  constructor(private readonly kyc: KycService) {}

  /**
   * Turns the signed-in rider account into a driver account. Afterwards the app
   * refreshes its token (POST /auth/refresh) to get the driver role.
   */
  @Post('apply')
  @Auth('rider', 'driver')
  @HttpCode(HttpStatus.NO_CONTENT)
  apply(@CurrentUser() user: AuthUser): Promise<void> {
    return this.kyc.apply(user)
  }

  @Get('kyc')
  @Auth('driver')
  overview(@CurrentUser() driver: AuthUser): Promise<KycOverview> {
    return this.kyc.overview(driver.id)
  }

  @Put('kyc/profile')
  @Auth('driver')
  saveProfile(
    @CurrentUser() driver: AuthUser,
    @Body(new ZodValidationPipe(KycProfileSchema)) input: KycProfileInput,
  ): Promise<KycOverview> {
    return this.kyc.saveProfile(driver.id, input)
  }

  @Put('kyc/vehicle')
  @Auth('driver')
  saveVehicle(
    @CurrentUser() driver: AuthUser,
    @Body(new ZodValidationPipe(KycVehicleSchema)) input: KycVehicleInput,
  ): Promise<KycOverview> {
    return this.kyc.saveVehicle(driver.id, input)
  }

  @Post('kyc/upload-url')
  @Auth('driver')
  uploadUrl(
    @CurrentUser() driver: AuthUser,
    @Body(new ZodValidationPipe(KycUploadRequestSchema)) input: KycUploadRequest,
  ): Promise<KycUploadTicket> {
    return this.kyc.uploadTicket(driver.id, input)
  }

  @Post('kyc/documents')
  @Auth('driver')
  confirmDocument(
    @CurrentUser() driver: AuthUser,
    @Body(new ZodValidationPipe(KycDocumentConfirmSchema)) input: KycDocumentConfirmInput,
  ): Promise<KycOverview> {
    return this.kyc.confirmDocument(driver.id, input)
  }

  @Post('kyc/submit')
  @Auth('driver')
  @HttpCode(HttpStatus.OK)
  submit(@CurrentUser() driver: AuthUser): Promise<KycOverview> {
    return this.kyc.submit(driver.id)
  }
}

/** Admin review of driver applications. */
@Controller('admin/drivers')
export class AdminDriversController {
  constructor(private readonly kyc: KycService) {}

  @Get()
  @AdminOnly('drivers.view')
  list(
    @Query(new ZodValidationPipe(ListDriversQuerySchema)) query: ListDriversQuery,
  ): Promise<DriverListItem[]> {
    return this.kyc.list(query)
  }

  /** Includes 5-minute links to view each document. */
  @Get(':id')
  @AdminOnly('drivers.view')
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<KycOverview> {
    return this.kyc.overview(id, true)
  }

  @Post(':id/decision')
  @AdminOnly('drivers.review')
  @HttpCode(HttpStatus.OK)
  decide(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(KycDecisionSchema)) input: KycDecisionInput,
  ): Promise<KycOverview> {
    return this.kyc.decide(admin, id, input)
  }
}
