import { Module } from '@nestjs/common'
import { LocationModule } from '../location/location.module.js'
import { DispatchService } from './dispatch.service.js'

@Module({
  imports: [LocationModule],
  providers: [DispatchService],
  exports: [DispatchService],
})
export class DispatchModule {}
