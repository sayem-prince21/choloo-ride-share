import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common'
import {
  EarningsQuerySchema,
  MarkPayoutPaidSchema,
  PAYOUT_STATUSES,
  PayoutRequestSchema,
  RecordDepositSchema,
  RejectPayoutSchema,
} from '@choloo/types'
import type {
  AdminPayoutRow,
  DriverBalanceRow,
  DriverEarnings,
  EarningsQuery,
  MarkPayoutPaidInput,
  PayoutRequest,
  PayoutRequestInput,
  RecordDepositInput,
  RejectPayoutInput,
} from '@choloo/types'
import { z } from 'zod'
import { Idempotent } from '../../common/idempotency/idempotency.interceptor.js'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly, Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { EarningsService } from './earnings.service.js'

const PayoutListQuerySchema = z.object({ status: z.enum(PAYOUT_STATUSES).default('requested') })

@Controller('drivers/me')
@Auth('driver')
export class DriverEarningsController {
  constructor(private readonly earnings: EarningsService) {}

  @Get('earnings')
  summary(
    @CurrentUser() driver: AuthUser,
    @Query(new ZodValidationPipe(EarningsQuerySchema)) query: EarningsQuery,
  ): Promise<DriverEarnings> {
    return this.earnings.summary(driver.id, query.range)
  }

  @Post('payout-requests')
  @Idempotent()
  requestPayout(
    @CurrentUser() driver: AuthUser,
    @Body(new ZodValidationPipe(PayoutRequestSchema)) input: PayoutRequestInput,
  ): Promise<PayoutRequest> {
    return this.earnings.requestPayout(driver, input)
  }
}

@Controller('admin')
export class AdminPayoutsController {
  constructor(private readonly earnings: EarningsService) {}

  @Get('payout-requests')
  @AdminOnly('payouts.manage')
  list(
    @Query(new ZodValidationPipe(PayoutListQuerySchema))
    query: z.infer<typeof PayoutListQuerySchema>,
  ): Promise<AdminPayoutRow[]> {
    return this.earnings.listRequests(query.status)
  }

  @Get('driver-balances')
  @AdminOnly('payouts.manage')
  balances(): Promise<DriverBalanceRow[]> {
    return this.earnings.balances()
  }

  @Post('payout-requests/:id/paid')
  @AdminOnly('payouts.manage')
  markPaid(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(MarkPayoutPaidSchema)) input: MarkPayoutPaidInput,
  ): Promise<PayoutRequest> {
    return this.earnings.markPaid(id, admin, input.reference)
  }

  @Post('payout-requests/:id/reject')
  @AdminOnly('payouts.manage')
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(RejectPayoutSchema)) input: RejectPayoutInput,
  ): Promise<PayoutRequest> {
    return this.earnings.reject(id, admin, input.note)
  }

  /** A retried click (same key) can't record the deposit twice. */
  @Post('drivers/:id/deposits')
  @AdminOnly('payouts.manage')
  @Idempotent()
  async deposit(
    @Param('id', ParseUUIDPipe) driverId: string,
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(RecordDepositSchema)) input: RecordDepositInput,
  ): Promise<{ balancePoisha: number }> {
    return {
      balancePoisha: await this.earnings.recordDeposit(
        driverId,
        admin,
        input.amountPoisha,
        input.reference,
      ),
    }
  }
}
