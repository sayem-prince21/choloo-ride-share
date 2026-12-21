import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common'
import { AddTeamMemberSchema, UpdateTeamMemberSchema } from '@choloo/types'
import type { AddTeamMemberInput, UpdateTeamMemberInput, User } from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { TeamService } from './team.service.js'

@Controller('admin/team')
@AdminOnly('team.manage')
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  list(): Promise<User[]> {
    return this.team.list()
  }

  @Post()
  add(
    @CurrentUser() actor: AuthUser,
    @Body(new ZodValidationPipe(AddTeamMemberSchema)) input: AddTeamMemberInput,
  ): Promise<User> {
    return this.team.add(actor, input)
  }

  @Patch(':id')
  changeRole(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateTeamMemberSchema)) input: UpdateTeamMemberInput,
  ): Promise<User> {
    return this.team.changeRole(actor, id, input.adminRole)
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.team.remove(actor, id)
  }
}
