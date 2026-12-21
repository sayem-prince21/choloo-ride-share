import { Module } from '@nestjs/common'
import { UsersModule } from '../users/users.module.js'
import { TeamController } from './team.controller.js'
import { TeamService } from './team.service.js'

@Module({
  imports: [UsersModule],
  controllers: [TeamController],
  providers: [TeamService],
})
export class TeamModule {}
