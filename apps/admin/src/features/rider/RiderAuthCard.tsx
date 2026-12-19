import { BdPhoneSchema } from '@choloo/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../shared/ui/Button'
import { TextField } from '../../shared/ui/TextField'
import { requestRiderOtp, verifyRiderOtp } from './api'
import { useRiderI18n } from './i18n'
import type { AuthModalMode, RiderAuthSession } from './session'
import { useRiderSession } from './session'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface RiderAuthCardProps {
  initialMode?: AuthModalMode
  reason?: string | null
  onAuthenticated: (session: RiderAuthSession) => void
  onClose?: () => void
}

export function RiderAuthCard({
  initialMode = 'login',
  reason,
  onAuthenticated,
  onClose,
}: RiderAuthCardProps) {
  const { t } = useRiderI18n()
  const queryClient = useQueryClient()
  const signIn = useRiderSession((s) => s.signIn)

  const [mode, setMode] = useState<AuthModalMode>(initialMode)
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [phoneError, setPhoneError] = useState<string>()
  const [nameError, setNameError] = useState<string>()
  const [emailError, setEmailError] = useState<string>()

  const sendCode = useMutation({ mutationFn: requestRiderOtp })
  const checkCode = useMutation({
    mutationFn: verifyRiderOtp,
    onSuccess: (result) => {
      signIn(result)
      void queryClient.invalidateQueries({ queryKey: ['rider'] })
      onAuthenticated(result)
    },
  })

  const codeSent = sendCode.isSuccess
  const error = checkCode.error?.message ?? sendCode.error?.message

  function switchMode(nextMode: AuthModalMode) {
    setMode(nextMode)
    sendCode.reset()
    checkCode.reset()
    setCode('')
    setPhoneError(undefined)
    setNameError(undefined)
    setEmailError(undefined)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()

    if (codeSent) {
      checkCode.mutate({
        phone: phone.trim(),
        code: code.trim(),
        mode,
        ...(mode === 'signup' && name.trim() ? { name: name.trim() } : {}),
        ...(mode === 'signup' && email.trim() ? { email: email.trim() } : {}),
      })
      return
    }

    const parsedPhone = BdPhoneSchema.safeParse(phone)
    const nextPhoneError = parsedPhone.success
      ? undefined
      : (parsedPhone.error.issues[0]?.message ?? t('error.generic'))

    let nextNameError: string | undefined
    let nextEmailError: string | undefined

    if (mode === 'signup') {
      if (name.trim().length < 2) {
        nextNameError = t('auth.nameRequired')
      }
      if (email.trim() && !EMAIL_RE.test(email.trim())) {
        nextEmailError = t('auth.emailInvalid')
      }
    }

    setPhoneError(nextPhoneError)
    setNameError(nextNameError)
    setEmailError(nextEmailError)

    if (!nextPhoneError && !nextNameError && !nextEmailError && parsedPhone.success) {
      sendCode.mutate({ phone: parsedPhone.data })
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-slate-900">
            {mode === 'signup' ? t('signIn.signupTitle') : t('signIn.title')}
          </h2>
          <p className="text-sm text-slate-600">
            {reason ?? (mode === 'signup' ? t('signIn.signupSubtitle') : t('signIn.subtitle'))}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t('auth.close')}
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            ✕
          </button>
        )}
      </div>

      <div
        role="tablist"
        aria-label={t('auth.tabLogin')}
        className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
      >
        {(['login', 'signup'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={mode === tab}
            onClick={() => switchMode(tab)}
            className={`min-h-[44px] rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors ${
              mode === tab
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab === 'login' ? t('auth.tabLogin') : t('auth.tabSignup')}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {mode === 'signup' && (
          <TextField
            label={t('auth.nameLabel')}
            value={name}
            onChange={(val) => {
              setName(val)
              if (nameError) setNameError(undefined)
            }}
            placeholder={t('auth.namePlaceholder')}
            disabled={codeSent}
            autoComplete="name"
            maxLength={80}
            error={nameError}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
          />
        )}

        <TextField
          label={t('auth.phoneLabel')}
          value={phone}
          onChange={(val) => {
            setPhone(val)
            if (phoneError) setPhoneError(undefined)
          }}
          placeholder={t('auth.phonePlaceholder')}
          inputMode="numeric"
          autoComplete="tel"
          disabled={codeSent}
          error={phoneError}
          className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
        />

        {mode === 'signup' && (
          <TextField
            label={t('auth.emailLabel')}
            value={email}
            onChange={(val) => {
              setEmail(val)
              if (emailError) setEmailError(undefined)
            }}
            placeholder={t('auth.emailPlaceholder')}
            type="email"
            autoComplete="email"
            disabled={codeSent}
            maxLength={120}
            error={emailError}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
          />
        )}

        {codeSent && (
          <div className="space-y-2 pt-1">
            <p className="text-xs font-medium text-emerald-700">
              {t('auth.codeSentTo', { phone: phone.trim() })}
            </p>
            <TextField
              label={t('auth.codeLabel')}
              value={code}
              onChange={setCode}
              placeholder="123456"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono text-sm tracking-widest tabular-nums outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
          </div>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <Button
        type="submit"
        loading={sendCode.isPending || checkCode.isPending}
        className="min-h-[48px] rounded-xl text-sm font-semibold"
      >
        {codeSent
          ? mode === 'signup'
            ? t('auth.createAccount')
            : t('auth.signIn')
          : t('auth.sendCode')}
      </Button>

      {codeSent && (
        <Button
          type="button"
          variant="secondary"
          className="min-h-[44px] rounded-xl"
          onClick={() => {
            sendCode.reset()
            checkCode.reset()
            setCode('')
          }}
        >
          {t('auth.changeNumber')}
        </Button>
      )}
    </form>
  )
}
