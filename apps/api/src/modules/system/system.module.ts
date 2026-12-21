import { Module } from '@nestjs/common'
import { MaintenanceWorker } from './maintenance.worker.js'
import { SystemController } from './system.controller.js'
import { SystemService } from './system.service.js'

@Module({ controllers: [SystemController], providers: [SystemService, MaintenanceWorker] })
export class SystemModule {}
