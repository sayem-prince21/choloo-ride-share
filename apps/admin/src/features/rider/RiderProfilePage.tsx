import { BdPhoneSchema } from '@choloo/types'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../shared/ui/Button'
import { TextField } from '../../shared/ui/TextField'
import { logoutRider, updateRiderProfile } from './api'
import { useRiderI18n } from './i18n'
import type { PaymentPreference, RiderProfile } from './session'
import { useRiderAuthModal, useRiderSession } from './session'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function RiderProfilePage() {
  const { t } = useRiderI18n()
  const session = useRiderSession((s) => s.session)
  const openAuthModal = useRiderAuthModal((s) => s.openModal)

  if (!session) {
    return (
      <section className="mx-auto max-w-lg py-6 sm:py-10">
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-slate-900">{t('profile.guestTitle')}</h1>
            <p className="text-sm text-slate-600">{t('profile.guestSubtitle')}</p>
          </div>

          <ul className="space-y-2.5 border-y border-slate-100 py-4 text-sm text-slate-700">
            <li>{t('profile.guestPoint1')}</li>
            <li>{t('profile.guestPoint2')}</li>
            <li>{t('profile.guestPoint3')}</li>
          </ul>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <Button
              type="button"
              className="min-h-[48px] rounded-xl font-semibold"
              onClick={() => openAuthModal({ mode: 'signup', reason: t('auth.reasonGeneral') })}
            >
              {t('common.createProfile')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-[48px] rounded-xl font-semibold"
              onClick={() => openAuthModal({ mode: 'login', reason: t('auth.reasonGeneral') })}
            >
              {t('common.signIn')}
            </Button>
          </div>
        </div>
      </section>
    )
  }

  return <SignedInProfileForm key={session.user.id} user={session.user} />
}

function SignedInProfileForm({ user }: { user: RiderProfile }) {
  const { language, setLanguage, t } = useRiderI18n()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const updateProfileInStore = useRiderSession((s) => s.updateProfile)
  const signOutStore = useRiderSession((s) => s.signOut)

  const [name, setName] = useState(user.name ?? '')
  const [email, setEmail] = useState(user.email ?? '')
  const [emergencyContact, setEmergencyContact] = useState(user.emergencyContact ?? '')
  const [preferredPayment, setPreferredPayment] = useState<PaymentPreference>(user.preferredPayment)
  const [emailError, setEmailError] = useState<string>()
  const [emergencyError, setEmergencyError] = useState<string>()
  const [savedNotice, setSavedNotice] = useState(false)

  const saveMutation = useMutation({
    mutationFn: updateRiderProfile,
    onSuccess: (updated) => {
      updateProfileInStore(updated)
      setName(updated.name ?? '')
      setEmail(updated.email ?? '')
      setEmergencyContact(updated.emergencyContact ?? '')
      setPreferredPayment(updated.preferredPayment)
      setSavedNotice(true)
    },
  })

  const logoutMutation = useMutation({
    mutationFn: logoutRider,
    onSettled: () => {
      signOutStore()
      queryClient.removeQueries({ queryKey: ['rider'] })
      void navigate('/')
    },
  })

  const displayName = user.name?.trim() || user.phone
  const initial = displayName.slice(0, 1).toUpperCase()
  const memberDate = new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-GB', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dhaka',
  }).format(new Date(user.createdAt))

  function handleSave(event: FormEvent) {
    event.preventDefault()
    setSavedNotice(false)

    const trimmedEmail = email.trim()
    const trimmedEmergency = emergencyContact.trim()

    let nextEmailError: string | undefined
    let nextEmergencyError: string | undefined

    if (trimmedEmail && !EMAIL_RE.test(trimmedEmail)) {
      nextEmailError = t('auth.emailInvalid')
    }
    if (trimmedEmergency && !BdPhoneSchema.safeParse(trimmedEmergency).success) {
      nextEmergencyError = t('auth.emergencyInvalid')
    }

    setEmailError(nextEmailError)
    setEmergencyError(nextEmergencyError)
    if (nextEmailError || nextEmergencyError) return

    saveMutation.mutate({
      name: name.trim(),
      email: trimmedEmail || null,
      emergencyContact: trimmedEmergency || null,
      preferredPayment,
    })
  }

  return (
    <section className="mx-auto max-w-2xl space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">{t('profile.title')}</h1>
        <p className="text-sm text-slate-600">{t('profile.subtitle')}</p>
      </header>

      <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xl font-bold text-white">
          {initial}
        </div>
        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-lg font-bold text-slate-900">{displayName}</p>
          <p className="text-xs text-slate-500">
            <span className="font-mono tabular-nums">{user.phone}</span> ·{' '}
            {t('profile.phoneVerified')} · {t('profile.memberSince', { date: memberDate })}
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"
      >
        <TextField
          label={t('auth.nameLabel')}
          value={name}
          onChange={(val) => {
            setName(val)
            setSavedNotice(false)
          }}
          placeholder={t('profile.namePlaceholder')}
          maxLength={80}
          autoComplete="name"
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t('auth.emailLabel')}
            value={email}
            onChange={(val) => {
              setEmail(val)
              setEmailError(undefined)
              setSavedNotice(false)
            }}
            placeholder={t('auth.emailPlaceholder')}
            type="email"
            maxLength={120}
            autoComplete="email"
            error={emailError}
          />
          <TextField
            label={t('profile.emergencyLabel')}
            value={emergencyContact}
            onChange={(val) => {
              setEmergencyContact(val)
              setEmergencyError(undefined)
              setSavedNotice(false)
            }}
            placeholder={t('profile.emergencyPlaceholder')}
            inputMode="numeric"
            autoComplete="tel"
            error={emergencyError}
          />
        </div>

        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-700">{t('profile.preferredPayment')}</p>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
            {(['cash', 'bkash', 'nagad'] as const).map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => {
                  setPreferredPayment(method)
                  setSavedNotice(false)
                }}
                className={`min-h-[44px] rounded-lg px-2 text-sm font-medium transition-colors ${
                  preferredPayment === method
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t(`trip.pay.${method}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-700">{t('profile.language')}</p>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            {(['bn', 'en'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`min-h-[44px] rounded-lg px-2 text-sm font-medium transition-colors ${
                  language === lang
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'bn' ? 'বাংলা' : 'English'}
              </button>
            ))}
          </div>
        </div>

        {saveMutation.isError && (
          <p className="text-sm text-red-600">{saveMutation.error.message}</p>
        )}
        {savedNotice && <p className="text-sm font-medium text-emerald-700">{t('profile.savedMessage')}</p>}

        <Button
          type="submit"
          loading={saveMutation.isPending}
          className="min-h-[48px] rounded-xl font-semibold sm:w-auto sm:px-6"
        >
          {t('profile.saveButton')}
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-slate-900">{t('profile.signOutTitle')}</p>
          <p className="text-xs text-slate-500">{t('profile.signOutHint')}</p>
        </div>
        <button
          type="button"
          disabled={logoutMutation.isPending}
          onClick={() => logoutMutation.mutate()}
          className="min-h-[44px] rounded-xl border border-red-200 bg-white px-5 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-60"
        >
          {t('common.signOut')}
        </button>
      </div>
    </section>
  )
}
