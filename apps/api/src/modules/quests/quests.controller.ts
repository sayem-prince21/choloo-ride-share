import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common'
import { CreateQuestSchema } from '@choloo/types'
import type { AdminQuest, CreateQuestInput, DriverQuest } from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly, Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { UsersService } from '../users/users.service.js'
import { QuestsService } from './quests.service.js'

@Controller('drivers/me/quests')
@Auth('driver')
export class DriverQuestsController {
  constructor(
    private readonly quests: QuestsService,
    private readonly users: UsersService,
  ) {}

  @Get()
  async list(@CurrentUser() driver: AuthUser): Promise<DriverQuest[]> {
    return this.quests.forDriver(driver.id, await this.users.findApprovedDriverVehicle(driver.id))
  }
}

@Controller('admin/quests')
export class AdminQuestsController {
  constructor(private readonly quests: QuestsService) {}

  @Get()
  @AdminOnly('quests.manage')
  list(): Promise<AdminQuest[]> {
    return this.quests.list()
  }

  @Post()
  @AdminOnly('quests.manage')
  create(
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(CreateQuestSchema)) input: CreateQuestInput,
  ): Promise<AdminQuest> {
    return this.quests.create(admin, input)
  }

  @Post(':id/deactivate')
  @AdminOnly('quests.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
  ): Promise<void> {
    return this.quests.deactivate(admin, id)
  }
}
