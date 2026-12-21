import { Module } from '@nestjs/common'
import { TripsModule } from '../trips/trips.module.js'
import { ScheduledRidesController } from './scheduled-rides.controller.js'
import { ScheduledRidesService } from './scheduled-rides.service.js'

@Module({
  imports: [TripsModule],
  controllers: [ScheduledRidesController],
  providers: [ScheduledRidesService],
})
export class SchedulingModule {}
