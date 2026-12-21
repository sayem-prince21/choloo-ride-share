import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtModule } from '@nestjs/jwt'
import type { Env } from '../../config/env.js'
import { RateLimiter } from '../../common/rate-limit/rate-limiter.js'
import { UsersModule } from '../users/users.module.js'
import { AuthController } from './auth.controller.js'
import { AuthService } from './auth.service.js'
import { OtpService } from './otp.service.js'
import { RefreshTokenService } from './refresh-token.service.js'

@Module({
  imports: [
    UsersModule,
    // Global so @Auth() works on controllers in every module.
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_SECRET', { infer: true }),
        signOptions: {
          expiresIn: config.get('JWT_EXPIRES_IN', { infer: true }) as `${number}m`,
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, OtpService, RefreshTokenService, RateLimiter],
  exports: [RefreshTokenService],
})
export class AuthModule {}
