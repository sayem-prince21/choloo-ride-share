import { z } from 'zod'
import { BdPhoneSchema } from './user.js'
import type { User } from './user.js'

export const RequestOtpSchema = z.object({
  phone: BdPhoneSchema,
})
export type RequestOtpInput = z.infer<typeof RequestOtpSchema>

export const VerifyOtpSchema = z.object({
  phone: BdPhoneSchema,
  code: z.string().regex(/^\d{6}$/, 'The code has 6 digits'),
})
export type VerifyOtpInput = z.infer<typeof VerifyOtpSchema>

export interface AuthSession {
  accessToken: string
  user: User
}
