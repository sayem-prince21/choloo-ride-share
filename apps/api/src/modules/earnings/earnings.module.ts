import { Module } from '@nestjs/common'
import { LedgerService } from '../payments/ledger.service.js'
import { AdminPayoutsController, DriverEarningsController } from './earnings.controller.js'
import { EarningsService } from './earnings.service.js'

@Module({
  controllers: [DriverEarningsController, AdminPayoutsController],
  providers: [EarningsService, LedgerService],
})
export class EarningsModule {}
