import type { AuthSession, RequestOtpInput, VerifyOtpInput } from '@choloo/types'
import { http } from '../../shared/api/http'

export function requestOtp(input: RequestOtpInput): Promise<void> {
  return http('/auth/otp/request', { method: 'POST', body: JSON.stringify(input) })
}

export function verifyOtp(input: VerifyOtpInput): Promise<AuthSession> {
  return http('/auth/otp/verify', {
    method: 'POST',
    body: JSON.stringify({ ...input, role: 'admin' }),
  })
}
