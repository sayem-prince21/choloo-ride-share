import { Module } from '@nestjs/common'
import { MaintenanceWorker } from './maintenance.worker.js'
import { MetricsCollector } from './metrics-collector.js'
import { SystemController } from './system.controller.js'
import { SystemService } from './system.service.js'

@Module({
  controllers: [SystemController],
  providers: [SystemService, MaintenanceWorker, MetricsCollector],
})
export class SystemModule {}
