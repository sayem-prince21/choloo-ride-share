import { z } from 'zod'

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
  createdAt: string
}

export const VEHICLE_TYPES = ['bike', 'car', 'cng'] as const
export type VehicleType = (typeof VEHICLE_TYPES)[number]
export const VehicleTypeSchema = z.enum(VEHICLE_TYPES)

export const DRIVER_STATUSES = ['offline', 'online', 'on_trip'] as const
export type DriverStatus = (typeof DRIVER_STATUSES)[number]
