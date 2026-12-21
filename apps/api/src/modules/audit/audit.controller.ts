import { Controller, Get, Query } from '@nestjs/common'
import { ListAuditQuerySchema } from '@choloo/types'
import type { AuditEntry, ListAuditQuery } from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly } from '../auth/auth.decorators.js'
import { AuditService } from './audit.service.js'

@Controller('admin/audit')
@AdminOnly('audit.view')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(ListAuditQuerySchema)) query: ListAuditQuery,
  ): Promise<AuditEntry[]> {
    return this.audit.list(query)
  }
}
