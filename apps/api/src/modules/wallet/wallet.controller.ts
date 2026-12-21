import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common'
import { ApplyReferralSchema, CreatePromoSchema, GrantCreditSchema } from '@choloo/types'
import type {
  ApplyReferralInput,
  CreatePromoInput,
  GrantCreditInput,
  Promo,
  Wallet,
} from '@choloo/types'
import { Idempotent } from '../../common/idempotency/idempotency.interceptor.js'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly, Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { PromoService } from './promo.service.js'
import { ReferralService } from './referral.service.js'
import { WalletService } from './wallet.service.js'

@Controller('me')
@Auth('rider')
export class WalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly referrals: ReferralService,
  ) {}

  @Get('wallet')
  async get(@CurrentUser() rider: AuthUser): Promise<Wallet> {
    const [balancePoisha, entries, code, canApplyCode, friendsRewarded] = await Promise.all([
      this.wallet.balance(rider.id),
      this.wallet.history(rider.id),
      this.referrals.codeFor(rider.id),
      this.referrals.canApply(rider.id),
      this.referrals.friendsRewarded(rider.id),
    ])
    return {
      balancePoisha,
      entries,
      referral: { code, rewardPoisha: this.referrals.rewardPoisha, canApplyCode, friendsRewarded },
    }
  }

  /** A new rider enters the code of the friend who invited them. */
  @Post('referral')
  @HttpCode(HttpStatus.NO_CONTENT)
  apply(
    @CurrentUser() rider: AuthUser,
    @Body(new ZodValidationPipe(ApplyReferralSchema)) input: ApplyReferralInput,
  ): Promise<void> {
    return this.referrals.apply(rider.id, input.code)
  }
}

@Controller('admin')
export class AdminWalletController {
  constructor(
    private readonly promos: PromoService,
    private readonly wallet: WalletService,
  ) {}

  @Get('promos')
  @AdminOnly('promos.manage')
  list(): Promise<Promo[]> {
    return this.promos.list()
  }

  @Post('promos')
  @AdminOnly('promos.manage')
  create(
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(CreatePromoSchema)) input: CreatePromoInput,
  ): Promise<Promo> {
    return this.promos.create(admin, input)
  }

  @Post('promos/:id/deactivate')
  @AdminOnly('promos.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
  ): Promise<void> {
    return this.promos.deactivate(admin, id)
  }

  /** Goodwill credit for a rider. A retried click (same key) can't give it twice. */
  @Post('credit')
  @AdminOnly('credit.grant')
  @Idempotent()
  async grant(
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(GrantCreditSchema)) input: GrantCreditInput,
  ): Promise<{ balancePoisha: number }> {
    return {
      balancePoisha: await this.wallet.adminGrant(
        admin,
        input.phone,
        input.amountPoisha,
        input.reason,
      ),
    }
  }
}
