import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { RefundSchema, StartPaymentSchema } from '@choloo/types'
import type { RefundInput, StartPaymentInput, StartedPayment } from '@choloo/types'
import { Idempotent } from '../../common/idempotency/idempotency.interceptor.js'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import type { Env } from '../../config/env.js'
import { AdminOnly, Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { PaymentsService } from './payments.service.js'
import type { PaymentOutcome } from './payments.service.js'
import { resultPage } from './result-page.js'

@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** The rider starts paying a completed trip online. Returns the provider's page. */
  @Post('trips/:id/payments')
  @Auth('rider')
  @Idempotent()
  start(
    @Param('id', ParseUUIDPipe) tripId: string,
    @CurrentUser() rider: AuthUser,
    @Body(new ZodValidationPipe(StartPaymentSchema)) input: StartPaymentInput,
  ): Promise<StartedPayment> {
    return this.payments.start(rider, tripId, input.method)
  }

  /** The driver took cash for a trip meant to be paid online. */
  @Post('trips/:id/payments/cash-received')
  @Auth('driver')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  cashReceived(
    @Param('id', ParseUUIDPipe) tripId: string,
    @CurrentUser() driver: AuthUser,
  ): Promise<void> {
    return this.payments.driverReceivedCash(tripId, driver)
  }

  // ---- Provider callbacks: public, verified inside the service.

  @Get('payments/bkash/callback')
  @Header('content-type', 'text/html; charset=utf-8')
  @Header('cache-control', 'no-store')
  async bkashCallback(
    @Query('payment') ourPaymentId: string,
    @Query('paymentID') bkashPaymentId: string,
    @Query('status') status: string,
  ): Promise<string> {
    const outcome = await this.payments
      .completeBkash(String(ourPaymentId ?? ''), String(bkashPaymentId ?? ''), String(status ?? ''))
      .catch((): PaymentOutcome => 'failed')
    return this.page(outcome)
  }

  /** SSLCommerz IPN: server to server. */
  @Post('payments/sslcommerz/ipn')
  @HttpCode(HttpStatus.OK)
  async sslcommerzIpn(@Body() body: Record<string, unknown>): Promise<{ received: true }> {
    await this.payments.completeSslcommerz(body).catch(() => 'failed')
    return { received: true }
  }

  /** SSLCommerz returns the rider's browser here (success, fail or cancel). */
  @Post('payments/sslcommerz/return/:outcome')
  @HttpCode(HttpStatus.OK)
  @Header('content-type', 'text/html; charset=utf-8')
  @Header('cache-control', 'no-store')
  async sslcommerzReturn(@Body() body: Record<string, unknown>): Promise<string> {
    const outcome = await this.payments
      .completeSslcommerz(body)
      .catch((): PaymentOutcome => 'failed')
    return this.page(outcome)
  }

  // ---- Admin

  @Post('admin/payments/:id/refund')
  @AdminOnly('payments.refund')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  refund(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(RefundSchema)) input: RefundInput,
  ): Promise<void> {
    return this.payments.refund(admin, paymentId, input)
  }

  private page(outcome: PaymentOutcome): string {
    return resultPage(outcome, this.config.get('RIDER_APP_RETURN_URL', { infer: true }))
  }
}
