import { Module } from '@nestjs/common'
import { LedgerService } from '../payments/ledger.service.js'
import { PromoService } from './promo.service.js'
import { ReferralService } from './referral.service.js'
import { AdminWalletController, WalletController } from './wallet.controller.js'
import { WalletService } from './wallet.service.js'

/** Rider credit, promo codes and referrals. Trips use it at booking, cancel and completion. */
@Module({
  controllers: [WalletController, AdminWalletController],
  providers: [WalletService, PromoService, ReferralService, LedgerService],
  exports: [WalletService, PromoService],
})
export class WalletModule {}
