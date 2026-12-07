import { Body, Controller, Delete, HttpCode, HttpStatus, Post, Query } from '@nestjs/common'
import { RegisterDeviceSchema } from '@choloo/types'
import type { RegisterDeviceInput } from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { PushService } from './push.service.js'

@Controller('devices')
@Auth()
export class DevicesController {
  constructor(private readonly push: PushService) {}

  /** The app calls this after sign-in with its Expo push token. */
  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  async register(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(RegisterDeviceSchema)) input: RegisterDeviceInput,
  ): Promise<void> {
    await this.push.registerDevice(user.id, input)
  }

  /** Called on sign-out so the next user of this phone gets no one else's alerts. */
  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async unregister(@CurrentUser() user: AuthUser, @Query('token') token: string): Promise<void> {
    await this.push.unregisterDevice(user.id, token)
  }
}
