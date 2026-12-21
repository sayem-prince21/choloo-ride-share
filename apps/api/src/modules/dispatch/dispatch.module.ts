import { Module } from '@nestjs/common'
import { LocationModule } from '../location/location.module.js'
import { DispatchService } from './dispatch.service.js'
import { DriverStatsController } from './driver-stats.controller.js'

@Module({
  imports: [LocationModule],
  controllers: [DriverStatsController],
  providers: [DispatchService],
  exports: [DispatchService],
})
export class DispatchModule {}
