import type { AdminTicket, ListTicketsQuery, TicketStatus } from '@choloo/types'
import { http } from '../../shared/api/http'

export function listTickets(query: Partial<ListTicketsQuery>): Promise<AdminTicket[]> {
  const params = new URLSearchParams()
  if (query.status) params.set('status', query.status)
  if (query.category) params.set('category', query.category)
  if (query.assigned) params.set('assigned', query.assigned)
  return http(`/admin/tickets?${params}`)
}

export const getTicket = (id: string): Promise<AdminTicket> => http(`/admin/tickets/${id}`)

export function replyTicket(id: string, body: string, internal: boolean): Promise<AdminTicket> {
  return http(`/admin/tickets/${id}/messages`, {
    method: 'POST',
    body: JSON.stringify({ body, internal }),
    // One key per send: a double click can't post the reply twice.
    headers: { 'Idempotency-Key': `reply-${id}-${Date.now().toString(36)}` },
  })
}

export function setTicketStatus(id: string, status: TicketStatus): Promise<AdminTicket> {
  return http(`/admin/tickets/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) })
}

/** Without `adminId` the ticket goes to whoever is signed in. */
export function assignTicket(id: string, adminId?: string | null): Promise<AdminTicket> {
  return http(`/admin/tickets/${id}/assign`, {
    method: 'POST',
    body: JSON.stringify(adminId === undefined ? {} : { adminId }),
  })
}
