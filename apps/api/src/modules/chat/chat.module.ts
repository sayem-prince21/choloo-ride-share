import { Module } from '@nestjs/common'
import { RateLimiter } from '../../common/rate-limit/rate-limiter.js'
import { AdminChatController, ChatController } from './chat.controller.js'
import { ChatService } from './chat.service.js'

@Module({
  controllers: [ChatController, AdminChatController],
  providers: [ChatService, RateLimiter],
})
export class ChatModule {}
