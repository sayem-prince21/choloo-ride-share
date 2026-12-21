import { Module } from '@nestjs/common'
import { LedgerService } from '../payments/ledger.service.js'
import { UsersModule } from '../users/users.module.js'
import { AdminQuestsController, DriverQuestsController } from './quests.controller.js'
import { QuestsService } from './quests.service.js'

@Module({
  imports: [UsersModule],
  controllers: [DriverQuestsController, AdminQuestsController],
  providers: [QuestsService, LedgerService],
  exports: [QuestsService],
})
export class QuestsModule {}
