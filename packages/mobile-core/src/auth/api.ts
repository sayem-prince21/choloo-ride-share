import type { AuthSession, RequestOtpInput, VerifyOtpInput } from '@choloo/types'
import type { Http } from '../api/http'

export function createAuthApi(http: Http) {
  return {
    requestOtp: (input: RequestOtpInput) =>
      http<void>('/auth/otp/request', { method: 'POST', body: JSON.stringify(input) }),
    verifyOtp: (input: VerifyOtpInput) =>
      http<AuthSession>('/auth/otp/verify', { method: 'POST', body: JSON.stringify(input) }),
  }
}

export type AuthApi = ReturnType<typeof createAuthApi>
