import type { TicketCategory, TicketPriority, TicketStatus } from '@choloo/types'

export const CATEGORY_LABELS: Record<TicketCategory, string> = {
  lost_item: 'Lost item',
  driver_behaviour: 'Driver behaviour',
  rider_behaviour: 'Rider behaviour',
  fare_issue: 'Fare',
  payment_issue: 'Payment',
  safety: 'Safety',
  app_problem: 'App problem',
  other: 'Other',
}

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  waiting_on_user: 'Waiting on user',
  resolved: 'Resolved',
  closed: 'Closed',
}

export const PRIORITY_STYLES: Record<TicketPriority, string> = {
  urgent: 'bg-red-100 text-red-800',
  high: 'bg-amber-100 text-amber-800',
  normal: 'bg-slate-100 text-slate-600',
}
