import { BdPhoneSchema } from '@choloo/types'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate } from 'react-router'
import { Button } from '../../shared/ui/Button'
import { TextField } from '../../shared/ui/TextField'
import { requestOtp, verifyOtp } from './api'
import { useSession } from './session'

export function LoginPage() {
  const session = useSession((state) => state.session)
  const signIn = useSession((state) => state.signIn)
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [phoneError, setPhoneError] = useState<string>()

  const sendCode = useMutation({ mutationFn: requestOtp })
  const checkCode = useMutation({
    mutationFn: verifyOtp,
    onSuccess: (result) => {
      if (result.user.role === 'admin') signIn(result)
    },
  })

  if (session?.user.role === 'admin') return <Navigate to="/admin/trips" replace />

  const codeSent = sendCode.isSuccess
  const notAdmin = checkCode.isSuccess && checkCode.data.user.role !== 'admin'
  const error = notAdmin
    ? 'This account is not an admin.'
    : (checkCode.error?.message ?? sendCode.error?.message)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (codeSent) {
      checkCode.mutate({ phone, code })
      return
    }
    const parsed = BdPhoneSchema.safeParse(phone)
    setPhoneError(parsed.success ? undefined : parsed.error.issues[0]?.message)
    if (parsed.success) sendCode.mutate({ phone: parsed.data })
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h1 className="text-xl font-semibold text-slate-900">Choloo Admin</h1>
        <TextField
          label="Mobile number"
          value={phone}
          onChange={setPhone}
          placeholder="01XXXXXXXXX"
          inputMode="numeric"
          disabled={codeSent}
          error={phoneError}
        />
        {codeSent && (
          <TextField
            label="6-digit code"
            value={code}
            onChange={setCode}
            inputMode="numeric"
            autoFocus
          />
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button type="submit" loading={sendCode.isPending || checkCode.isPending}>
          {codeSent ? 'Sign in' : 'Send code'}
        </Button>
      </form>
    </main>
  )
}
