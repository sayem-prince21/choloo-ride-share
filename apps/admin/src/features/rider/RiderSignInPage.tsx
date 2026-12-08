import { BdPhoneSchema } from '@choloo/types'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { Button } from '../../shared/ui/Button'
import { TextField } from '../../shared/ui/TextField'
import { requestRiderOtp, verifyRiderOtp } from './api'
import { useRiderI18n } from './i18n'
import { useRiderSession } from './session'

export function RiderSignInPage() {
  const { t } = useRiderI18n()
  const navigate = useNavigate()
  const session = useRiderSession((s) => s.session)
  const signIn = useRiderSession((s) => s.signIn)

  const [phone, setPhone] = useState('01711223344')
  const [code, setCode] = useState('')
  const [phoneError, setPhoneError] = useState<string>()

  const sendCode = useMutation({ mutationFn: requestRiderOtp })
  const checkCode = useMutation({
    mutationFn: verifyRiderOtp,
    onSuccess: (result) => {
      signIn(result)
      void navigate('/')
    },
  })

  if (session) return <Navigate to="/" replace />

  const codeSent = sendCode.isSuccess
  const error = checkCode.error?.message ?? sendCode.error?.message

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
    <main className="mx-auto flex min-h-[75vh] max-w-md items-center justify-center px-4 py-12">
      <form
        onSubmit={handleSubmit}
        className="w-full space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">{t('signIn.title')}</h1>
          <p className="text-sm text-slate-600">{t('signIn.subtitle')}</p>
        </div>

        <TextField
          label={t('auth.phoneLabel')}
          value={phone}
          onChange={setPhone}
          placeholder={t('auth.phonePlaceholder')}
          inputMode="numeric"
          disabled={codeSent}
          error={phoneError}
        />

        {codeSent && (
          <div className="space-y-2">
            <p className="text-xs text-emerald-700">{t('auth.codeSentTo', { phone })}</p>
            <TextField
              label={t('auth.codeLabel')}
              value={code}
              onChange={setCode}
              placeholder="123456"
              inputMode="numeric"
              autoFocus
            />
          </div>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}

        <Button
          type="submit"
          loading={sendCode.isPending || checkCode.isPending}
          className="min-h-[44px]"
        >
          {codeSent ? t('auth.signIn') : t('auth.sendCode')}
        </Button>

        {codeSent && (
          <Button
            type="button"
            variant="secondary"
            className="min-h-[44px]"
            onClick={() => {
              sendCode.reset()
              setCode('')
            }}
          >
            {t('auth.changeNumber')}
          </Button>
        )}
      </form>
    </main>
  )
}
