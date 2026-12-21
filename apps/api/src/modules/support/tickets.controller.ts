import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common'
import {
  AdminTicketReplySchema,
  AssignTicketSchema,
  CreateTicketSchema,
  ListTicketsQuerySchema,
  SetTicketStatusSchema,
  TicketReplySchema,
} from '@choloo/types'
import type {
  AdminTicket,
  AdminTicketReplyInput,
  AssignTicketInput,
  CreateTicketInput,
  ListTicketsQuery,
  SetTicketStatusInput,
  Ticket,
  TicketReplyInput,
} from '@choloo/types'
import { Idempotent } from '../../common/idempotency/idempotency.interceptor.js'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { AdminOnly, Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { TicketsService } from './tickets.service.js'

@Controller('tickets')
@Auth('rider', 'driver')
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Post()
  @Idempotent()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CreateTicketSchema)) input: CreateTicketInput,
  ): Promise<Ticket> {
    return this.tickets.create(user, input)
  }

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<Ticket[]> {
    return this.tickets.listMine(user)
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser): Promise<Ticket> {
    return this.tickets.getMine(id, user)
  }

  @Post(':id/messages')
  @Idempotent()
  reply(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(TicketReplySchema)) input: TicketReplyInput,
  ): Promise<Ticket> {
    return this.tickets.reply(id, user, input.body)
  }
}

@Controller('admin/tickets')
export class AdminTicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Get()
  @AdminOnly('tickets.handle')
  list(
    @Query(new ZodValidationPipe(ListTicketsQuerySchema)) query: ListTicketsQuery,
    @CurrentUser() admin: AuthUser,
  ): Promise<AdminTicket[]> {
    return this.tickets.adminList(query, admin)
  }

  @Get(':id')
  @AdminOnly('tickets.handle')
  get(@Param('id', ParseUUIDPipe) id: string): Promise<AdminTicket> {
    return this.tickets.adminGet(id)
  }

  @Post(':id/messages')
  @AdminOnly('tickets.handle')
  @Idempotent()
  reply(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(AdminTicketReplySchema)) input: AdminTicketReplyInput,
  ): Promise<AdminTicket> {
    return this.tickets.adminReply(id, admin, input.body, input.internal)
  }

  @Post(':id/status')
  @AdminOnly('tickets.handle')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(SetTicketStatusSchema)) input: SetTicketStatusInput,
  ): Promise<AdminTicket> {
    return this.tickets.setStatus(id, admin, input.status)
  }

  @Post(':id/assign')
  @AdminOnly('tickets.handle')
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(AssignTicketSchema)) input: AssignTicketInput,
  ): Promise<AdminTicket> {
    return this.tickets.assign(id, admin, input.adminId)
  }
}
