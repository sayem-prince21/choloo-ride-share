import { z } from 'zod'
import type { AdminRole } from './admin.js'

export const USER_ROLES = ['rider', 'driver', 'admin'] as const
export type UserRole = (typeof USER_ROLES)[number]

/** Bangladeshi mobile number: 11 digits, starting 013–019. */
export const BdPhoneSchema = z
  .string()
  .trim()
  .regex(/^01[3-9]\d{8}$/, 'Enter an 11-digit Bangladeshi mobile number')

export interface User {
  id: string
  phone: string
  name: string | null
  role: UserRole
  /** Set only for admins: what kind of admin they are. */
  adminRole: AdminRole | null
  createdAt: string
}

export const VEHICLE_TYPES = ['bike', 'car', 'cng'] as const
export type VehicleType = (typeof VEHICLE_TYPES)[number]
export const VehicleTypeSchema = z.enum(VEHICLE_TYPES)

export const DRIVER_STATUSES = ['offline', 'online', 'on_trip'] as const
export type DriverStatus = (typeof DRIVER_STATUSES)[number]

export const LANGUAGES = ['bn', 'en'] as const
export type Language = (typeof LANGUAGES)[number]

/** Body of POST /devices: registers this phone for push notifications. */
export const RegisterDeviceSchema = z.object({
  token: z.string().min(10).max(200),
  platform: z.enum(['android', 'ios']),
  language: z.enum(LANGUAGES).default('bn'),
})
export type RegisterDeviceInput = z.infer<typeof RegisterDeviceSchema>
