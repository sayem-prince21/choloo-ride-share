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
  /** Short-lived (15 minutes by default). Sent as `Authorization: Bearer …`. */
  accessToken: string
  /**
   * Long-lived, used once: POST /auth/refresh trades it for a new pair. Keep it in
   * secure storage only. Using an old one again signs that device out everywhere.
   */
  refreshToken: string
  user: User
}

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(20).max(200),
})
export type RefreshTokenInput = z.infer<typeof RefreshTokenSchema>
