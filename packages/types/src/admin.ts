import { z } from 'zod'
import { BdPhoneSchema } from './user.js'

/** Kinds of admin. Every admin account has exactly one. */
export const ADMIN_ROLES = ['super_admin', 'support'] as const
export type AdminRole = (typeof ADMIN_ROLES)[number]

/**
 * What each admin role may do. The API checks this on every admin request and the
 * admin panel uses it to hide what a role cannot use, so both read the same table.
 */
export const ADMIN_PERMISSIONS = {
  'trips.view': ['super_admin', 'support'],
  'trips.cancel': ['super_admin', 'support'],
  /** Reading a trip's private chat (complaints, lost items). Every read is audited. */
  'trips.messages': ['super_admin', 'support'],
  /** See SOS alerts and act on them. */
  'safety.respond': ['super_admin', 'support'],
  /** Complaints and lost items. */
  'tickets.handle': ['super_admin', 'support'],
  'drivers.view': ['super_admin', 'support'],
  'drivers.review': ['super_admin'],
  'payments.refund': ['super_admin'],
  'promos.manage': ['super_admin'],
  'credit.grant': ['super_admin'],
  /** Pay drivers out and record their deposits: money leaves or enters the business. */
  'payouts.manage': ['super_admin'],
  'quests.manage': ['super_admin'],
  /** Let a driver held for fake GPS drive again. */
  'drivers.gps_release': ['super_admin', 'support'],
  /** See and retry failed background work. */
  'system.manage': ['super_admin'],
  'team.manage': ['super_admin'],
  'audit.view': ['super_admin'],
} as const satisfies Record<string, readonly AdminRole[]>
export type AdminPermission = keyof typeof ADMIN_PERMISSIONS

export function adminCan(role: AdminRole | null | undefined, permission: AdminPermission): boolean {
  return role ? (ADMIN_PERMISSIONS[permission] as readonly AdminRole[]).includes(role) : false
}

/** Body of POST /admin/team: makes a phone number an admin of the given role. */
export const AddTeamMemberSchema = z.object({
  phone: BdPhoneSchema,
  name: z.string().trim().min(1).max(80).optional(),
  adminRole: z.enum(ADMIN_ROLES),
})
export type AddTeamMemberInput = z.infer<typeof AddTeamMemberSchema>

export const UpdateTeamMemberSchema = z.object({ adminRole: z.enum(ADMIN_ROLES) })
export type UpdateTeamMemberInput = z.infer<typeof UpdateTeamMemberSchema>

/** Body of POST /admin/trips/:id/cancel. Support must say why; it goes in the audit log. */
export const AdminCancelTripSchema = z.object({
  reason: z.string().trim().min(3, 'Write a short reason').max(300),
})
export type AdminCancelTripInput = z.infer<typeof AdminCancelTripSchema>

export const AUDIT_ACTIONS = [
  'team.added',
  'team.role_changed',
  'team.removed',
  'trip.cancelled',
  'driver.approved',
  'driver.rejected',
  'driver.suspended',
  'driver.reinstated',
  'payment.refunded',
  'trip.messages_viewed',
  'sos.acknowledged',
  'sos.resolved',
  'promo.created',
  'promo.deactivated',
  'credit.granted',
  'payout.paid',
  'payout.rejected',
  'deposit.recorded',
  'quest.created',
  'quest.deactivated',
  'job.retried',
  'job.discarded',
  'outbox.retried',
  'driver.gps_hold_released',
] as const
export type AuditAction = (typeof AUDIT_ACTIONS)[number]

/** One admin action, as GET /admin/audit returns it. */
export interface AuditEntry {
  id: string
  actor: { id: string; name: string | null; phone: string }
  action: AuditAction
  targetType:
    'user' | 'trip' | 'driver' | 'payment' | 'sos' | 'promo' | 'payout' | 'quest' | 'job' | 'outbox'
  targetId: string
  details: Record<string, unknown>
  createdAt: string
}

export const ListAuditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** `createdAt` of the last entry of the previous page. */
  before: z.string().datetime().optional(),
})
export type ListAuditQuery = z.infer<typeof ListAuditQuerySchema>
