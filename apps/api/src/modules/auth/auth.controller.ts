import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  NotFoundException,
  Post,
} from '@nestjs/common'
import { RefreshTokenSchema, RequestOtpSchema, VerifyOtpSchema } from '@choloo/types'
import type {
  AuthSession,
  RefreshTokenInput,
  RequestOtpInput,
  User,
  VerifyOtpInput,
} from '@choloo/types'
import { RateLimiter } from '../../common/rate-limit/rate-limiter.js'
import type { RateLimit } from '../../common/rate-limit/rate-limiter.js'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { UsersService } from '../users/users.service.js'
import { Auth, CurrentUser } from './auth.decorators.js'
import type { AuthUser } from './auth.types.js'
import { AuthService } from './auth.service.js'

/**
 * Limits on top of the OTP rules (one code a minute, 5 tries per code). They stop
 * someone from burning our SMS budget or guessing codes across many numbers.
 */
const LIMITS = {
  otpPerIp: { name: 'otp-request-ip', limit: 10, windowSeconds: 15 * 60 },
  otpPerPhone: { name: 'otp-request-phone', limit: 5, windowSeconds: 60 * 60 },
  verifyPerIp: { name: 'otp-verify-ip', limit: 30, windowSeconds: 15 * 60 },
  refreshPerIp: { name: 'refresh-ip', limit: 120, windowSeconds: 15 * 60 },
} satisfies Record<string, RateLimit>

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
    private readonly limiter: RateLimiter,
  ) {}

  /** Step 1 of sign-in: text a 6-digit code to the phone. */
  @Post('otp/request')
  @HttpCode(HttpStatus.NO_CONTENT)
  async requestOtp(
    @Ip() ip: string,
    @Body(new ZodValidationPipe(RequestOtpSchema)) input: RequestOtpInput,
  ): Promise<void> {
    await this.limiter.hit(LIMITS.otpPerIp, ip)
    await this.limiter.hit(LIMITS.otpPerPhone, input.phone)
    await this.auth.requestOtp(input.phone)
  }

  /** Step 2 of sign-in: trade the code for an access token. */
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  async verifyOtp(
    @Ip() ip: string,
    @Body(new ZodValidationPipe(VerifyOtpSchema)) input: VerifyOtpInput,
  ): Promise<AuthSession> {
    await this.limiter.hit(LIMITS.verifyPerIp, ip)
    return this.auth.verifyOtp(input.phone, input.code)
  }

  /** Apps call this when the access token has expired (401). */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Ip() ip: string,
    @Body(new ZodValidationPipe(RefreshTokenSchema)) input: RefreshTokenInput,
  ): Promise<AuthSession> {
    await this.limiter.hit(LIMITS.refreshPerIp, ip)
    return this.auth.refresh(input.refreshToken)
  }

  /** Signs this device out: its refresh token stops working. */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Body(new ZodValidationPipe(RefreshTokenSchema)) input: RefreshTokenInput,
  ): Promise<void> {
    await this.auth.logout(input.refreshToken)
  }

  @Get('me')
  @Auth()
  async me(@CurrentUser() current: AuthUser): Promise<User> {
    const user = await this.users.findById(current.id)
    if (!user) throw new NotFoundException('Account no longer exists')
    return user
  }
}
