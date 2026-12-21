import { Controller, Get, Query } from '@nestjs/common'
import { HeatmapQuerySchema } from '@choloo/types'
import type { Heatmap, HeatmapQuery } from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly, Auth } from '../auth/auth.decorators.js'
import { HeatmapService } from './heatmap.service.js'

@Controller()
export class HeatmapController {
  constructor(private readonly heatmap: HeatmapService) {}

  /** Busy areas near the driver, so they can move towards riders. */
  @Get('drivers/me/heatmap')
  @Auth('driver')
  near(@Query(new ZodValidationPipe(HeatmapQuerySchema)) query: HeatmapQuery): Promise<Heatmap> {
    return this.heatmap.near(query)
  }

  /** The whole city, for operations. */
  @Get('admin/heatmap')
  @AdminOnly('trips.view')
  city(): Promise<Heatmap> {
    return this.heatmap.city()
  }
}
