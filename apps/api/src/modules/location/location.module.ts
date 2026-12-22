import { Module } from '@nestjs/common'
import { UsersModule } from '../users/users.module.js'
import { GpsAdminController } from './gps-admin.controller.js'
import { GpsFlagsService } from './gps-flags.service.js'
import { LocationController } from './location.controller.js'
import { LocationService } from './location.service.js'

@Module({
  imports: [UsersModule],
  controllers: [LocationController, GpsAdminController],
  providers: [LocationService, GpsFlagsService],
  exports: [LocationService],
})
export class LocationModule {}
