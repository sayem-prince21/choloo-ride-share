import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
} from '@nestjs/common'
import { RequestOtpSchema, VerifyOtpSchema } from '@choloo/types'
import type { AuthSession, RequestOtpInput, User, VerifyOtpInput } from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { UsersService } from '../users/users.service.js'
import { Auth, CurrentUser } from './auth.decorators.js'
import type { AuthUser } from './auth.types.js'
import { AuthService } from './auth.service.js'

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
  ) {}

  /** Step 1 of sign-in: text a 6-digit code to the phone. */
  @Post('otp/request')
  @HttpCode(HttpStatus.NO_CONTENT)
  async requestOtp(
    @Body(new ZodValidationPipe(RequestOtpSchema)) input: RequestOtpInput,
  ): Promise<void> {
    await this.auth.requestOtp(input.phone)
  }

  /** Step 2 of sign-in: trade the code for an access token. */
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  verifyOtp(
    @Body(new ZodValidationPipe(VerifyOtpSchema)) input: VerifyOtpInput,
  ): Promise<AuthSession> {
    return this.auth.verifyOtp(input.phone, input.code)
  }

  @Get('me')
  @Auth()
  async me(@CurrentUser() current: AuthUser): Promise<User> {
    const user = await this.users.findById(current.id)
    if (!user) throw new NotFoundException('Account no longer exists')
    return user
  }
}
