import { Module } from '@nestjs/common'
import { LocationModule } from '../location/location.module.js'
import { HeatmapController } from './heatmap.controller.js'
import { HeatmapService } from './heatmap.service.js'

@Module({
  imports: [LocationModule],
  controllers: [HeatmapController],
  providers: [HeatmapService],
})
export class HeatmapModule {}
