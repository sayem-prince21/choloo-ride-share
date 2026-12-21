import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common'
import {
  AddTrustedContactSchema,
  ListSosQuerySchema,
  RaiseSosSchema,
  ResolveSosSchema,
  ShareTripSchema,
} from '@choloo/types'
import type {
  AddTrustedContactInput,
  ListSosQuery,
  RaiseSosInput,
  ResolveSosInput,
  ShareTripInput,
  SosAlert,
  SosReceipt,
  TripShareLink,
  TrustedContact,
} from '@choloo/types'
import type { Response } from 'express'
import { Idempotent } from '../../common/idempotency/idempotency.interceptor.js'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly, Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { SafetyService } from './safety.service.js'
import { expiredSharePage, sharedTripPage } from './share-page.js'
import { TripSharesService } from './trip-shares.service.js'

@Controller('me/trusted-contacts')
@Auth('rider', 'driver')
export class TrustedContactsController {
  constructor(private readonly safety: SafetyService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<TrustedContact[]> {
    return this.safety.listContacts(user)
  }

  @Post()
  add(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(AddTrustedContactSchema)) input: AddTrustedContactInput,
  ): Promise<TrustedContact> {
    return this.safety.addContact(user, input)
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.safety.removeContact(user, id)
  }
}

@Controller('trips/:id')
@Auth('rider', 'driver')
export class TripSafetyController {
  constructor(private readonly safety: SafetyService) {}

  /** A live link for people without the app; optionally texted to trusted contacts. */
  @Post('share')
  share(
    @Param('id', ParseUUIDPipe) tripId: string,
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ShareTripSchema)) input: ShareTripInput,
  ): Promise<TripShareLink> {
    return this.safety.share(tripId, user, input.notifyContacts)
  }

  /** Turns off every link this user made for the trip. */
  @Delete('share')
  @HttpCode(HttpStatus.NO_CONTENT)
  stopSharing(
    @Param('id', ParseUUIDPipe) tripId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    return this.safety.stopSharing(tripId, user)
  }

  @Post('sos')
  @Idempotent()
  sos(
    @Param('id', ParseUUIDPipe) tripId: string,
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(RaiseSosSchema)) input: RaiseSosInput,
  ): Promise<SosReceipt> {
    return this.safety.raiseSos(tripId, user, input)
  }
}

/** The public live-ride page from the SMS. No sign-in: the unguessable link is the key. */
@Controller('share')
export class SharePageController {
  constructor(private readonly shares: TripSharesService) {}

  @Get(':token')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  async page(
    @Param('token') token: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    try {
      return sharedTripPage(await this.shares.view(token))
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error
      res.status(HttpStatus.NOT_FOUND)
      return expiredSharePage()
    }
  }
}

@Controller('admin/sos')
export class AdminSosController {
  constructor(private readonly safety: SafetyService) {}

  @Get()
  @AdminOnly('safety.respond')
  list(@Query(new ZodValidationPipe(ListSosQuerySchema)) query: ListSosQuery): Promise<SosAlert[]> {
    return this.safety.listAlerts(query)
  }

  @Post(':id/acknowledge')
  @AdminOnly('safety.respond')
  @HttpCode(HttpStatus.NO_CONTENT)
  acknowledge(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
  ): Promise<void> {
    return this.safety.acknowledge(id, admin)
  }

  @Post(':id/resolve')
  @AdminOnly('safety.respond')
  @HttpCode(HttpStatus.NO_CONTENT)
  resolve(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(ResolveSosSchema)) input: ResolveSosInput,
  ): Promise<void> {
    return this.safety.resolve(id, admin, input.note)
  }
}
