import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common'
import type { DeadOutboxEvent, FailedJob, SystemStatus } from '@choloo/types'
import { AdminOnly, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { SystemService } from './system.service.js'

@Controller('admin/system')
export class SystemController {
  constructor(private readonly system: SystemService) {}

  @Get('status')
  @AdminOnly('system.manage')
  status(): Promise<SystemStatus> {
    return this.system.status()
  }

  @Get('failed-jobs')
  @AdminOnly('system.manage')
  failedJobs(): Promise<FailedJob[]> {
    return this.system.failedJobs()
  }

  @Post('failed-jobs/:id/retry')
  @AdminOnly('system.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  retryJob(@Param('id') id: string, @CurrentUser() admin: AuthUser): Promise<void> {
    return this.system.retryJob(id, admin)
  }

  @Delete('failed-jobs/:id')
  @AdminOnly('system.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  discardJob(@Param('id') id: string, @CurrentUser() admin: AuthUser): Promise<void> {
    return this.system.discardJob(id, admin)
  }

  @Get('dead-events')
  @AdminOnly('system.manage')
  deadEvents(): Promise<DeadOutboxEvent[]> {
    return this.system.deadEvents()
  }

  @Post('dead-events/:id/retry')
  @AdminOnly('system.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  retryEvent(@Param('id', ParseIntPipe) id: number, @CurrentUser() admin: AuthUser): Promise<void> {
    return this.system.retryEvent(id, admin)
  }
}
