import { Module } from '@nestjs/common'
import { UsersModule } from '../users/users.module.js'
import { LocationController } from './location.controller.js'
import { LocationService } from './location.service.js'

@Module({
  imports: [UsersModule],
  controllers: [LocationController],
  providers: [LocationService],
  exports: [LocationService],
})
export class LocationModule {}
