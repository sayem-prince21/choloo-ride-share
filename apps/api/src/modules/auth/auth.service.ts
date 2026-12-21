import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import type { AuthSession, User } from '@choloo/types'
import { SMS_SENDER, SmsUnavailableError } from '../notifications/sms-sender.js'
import type { SmsSender } from '../notifications/sms-sender.js'
import { UsersService } from '../users/users.service.js'
import type { JwtPayload } from './auth.types.js'
import { OtpService } from './otp.service.js'
import { RefreshTokenService } from './refresh-token.service.js'

@Injectable()
export class AuthService {
  constructor(
    private readonly otp: OtpService,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly refreshTokens: RefreshTokenService,
    @Inject(SMS_SENDER) private readonly sms: SmsSender,
  ) {}

  async requestOtp(phone: string): Promise<void> {
    const code = await this.otp.issue(phone)
    try {
      await this.sms.send(phone, `Your Choloo code is ${code}. It expires in 5 minutes.`)
    } catch (error) {
      await this.otp.release(phone)
      if (error instanceof SmsUnavailableError) {
        throw new ServiceUnavailableException('We could not send the SMS. Try again in a minute.')
      }
      throw error
    }
  }

  async verifyOtp(phone: string, code: string): Promise<AuthSession> {
    const valid = await this.otp.verify(phone, code)
    if (!valid) throw new UnauthorizedException('Wrong or expired code')

    const user = await this.users.findOrCreateByPhone(phone)
    return this.session(user, await this.refreshTokens.issue(user.id, user.role))
  }

  /** Trades a refresh token for a new pair. The role comes fresh from the database. */
  async refresh(refreshToken: string): Promise<AuthSession> {
    const rotated = await this.refreshTokens.rotate(
      refreshToken,
      async (userId) => (await this.users.findById(userId))?.role ?? null,
    )
    const user = await this.users.findById(rotated.userId)
    if (!user) throw new UnauthorizedException('Account no longer exists')
    return this.session(user, rotated.refreshToken)
  }

  logout(refreshToken: string): Promise<void> {
    return this.refreshTokens.revokeFamilyOf(refreshToken)
  }

  private async session(user: User, refreshToken: string): Promise<AuthSession> {
    const payload: JwtPayload = { sub: user.id, role: user.role }
    return { accessToken: await this.jwt.signAsync(payload), refreshToken, user }
  }
}
