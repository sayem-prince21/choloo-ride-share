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
import { SendMessageSchema } from '@choloo/types'
import type { SendMessageInput, TripMessage } from '@choloo/types'
import { Idempotent } from '../../common/idempotency/idempotency.interceptor.js'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly, Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { ChatService } from './chat.service.js'

@Controller('trips/:id/messages')
@Auth('rider', 'driver')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  list(
    @Param('id', ParseUUIDPipe) tripId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<TripMessage[]> {
    return this.chat.list(tripId, user)
  }

  /** A retry with the same Idempotency-Key (weak network) returns the first message, never a copy. */
  @Post()
  @Idempotent()
  send(
    @Param('id', ParseUUIDPipe) tripId: string,
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(SendMessageSchema)) input: SendMessageInput,
  ): Promise<TripMessage> {
    return this.chat.send(tripId, user, input.body)
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  markRead(
    @Param('id', ParseUUIDPipe) tripId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    return this.chat.markRead(tripId, user)
  }
}

@Controller('admin/trips/:id/messages')
export class AdminChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  @AdminOnly('trips.messages')
  list(
    @Param('id', ParseUUIDPipe) tripId: string,
    @CurrentUser() admin: AuthUser,
  ): Promise<TripMessage[]> {
    return this.chat.adminList(tripId, admin)
  }
}
