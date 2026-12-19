import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import type { SavedPlace, SavedPlaceLabel } from '@choloo/types'
import { Button } from '../../shared/ui/Button'
import { placesApi } from './api'
import { DHAKA_MAP_SPOTS } from './fare'
import { useRiderI18n } from './i18n'
import { useRiderAuthModal, useRiderSession } from './session'

export function SavedPlacesPage() {
  const { language, t } = useRiderI18n()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useRiderSession((s) => s.session)
  const openAuthModal = useRiderAuthModal((s) => s.openModal)

  const [label, setLabel] = useState<SavedPlaceLabel>('other')
  const [customName, setCustomName] = useState('')
  const [spotId, setSpotId] = useState(DHAKA_MAP_SPOTS[0]?.id ?? 'uttara')

  const saved = useQuery({
    queryKey: ['rider', 'saved-places', session?.user.id],
    queryFn: placesApi.listSaved,
    enabled: Boolean(session),
  })

  const create = useMutation({
    mutationFn: placesApi.save,
    onSuccess: () => {
      setCustomName('')
      void queryClient.invalidateQueries({ queryKey: ['rider', 'saved-places'] })
    },
  })

  const remove = useMutation({
    mutationFn: placesApi.remove,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['rider', 'saved-places'] }),
  })

  function handleSave(event: FormEvent) {
    event.preventDefault()
    const spot = DHAKA_MAP_SPOTS.find((s) => s.id === spotId)
    if (!spot) return
    create.mutate({
      label,
      ...(label === 'other' && customName.trim() ? { name: customName.trim() } : {}),
      place: { address: spot.address, lat: spot.lat, lng: spot.lng },
    })
  }

  if (!session) {
    return (
      <section className="mx-auto max-w-lg py-6 sm:py-10">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
          <h1 className="text-xl font-bold text-slate-900">{t('guard.placesTitle')}</h1>
          <p className="text-sm text-slate-600">{t('guard.placesSubtitle')}</p>
          <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:justify-center">
            <Button
              type="button"
              className="min-h-[44px] rounded-xl sm:w-auto sm:px-6"
              onClick={() => openAuthModal({ mode: 'login', reason: t('auth.reasonSavePlace') })}
            >
              {t('common.signIn')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-[44px] rounded-xl sm:w-auto sm:px-6"
              onClick={() => openAuthModal({ mode: 'signup', reason: t('auth.reasonSavePlace') })}
            >
              {t('common.createProfile')}
            </Button>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">{t('places.title')}</h1>
        <p className="text-sm text-slate-600">{t('places.subtitle')}</p>
      </header>

      <form
        onSubmit={handleSave}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <p className="text-sm font-semibold text-slate-900">{t('places.addTitle')}</p>
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
          {(['home', 'work', 'other'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setLabel(option)}
              className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                label === option
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(`places.${option}`)}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="saved-spot-select" className="block text-xs font-medium text-slate-500">
              {t('places.pickLocation')}
            </label>
            <select
              id="saved-spot-select"
              value={spotId}
              onChange={(e) => setSpotId(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            >
              {DHAKA_MAP_SPOTS.map((spot) => (
                <option key={spot.id} value={spot.id}>
                  {language === 'bn' ? spot.shortLabelBn : spot.shortLabelEn} — {spot.address}
                </option>
              ))}
            </select>
          </div>

          {label === 'other' && (
            <div className="space-y-1">
              <label htmlFor="saved-custom-name" className="block text-xs font-medium text-slate-500">
                {t('places.customName')}
              </label>
              <input
                id="saved-custom-name"
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={t('places.customName')}
                maxLength={60}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
              />
            </div>
          )}
        </div>

        <Button
          type="submit"
          loading={create.isPending}
          className="min-h-[44px] rounded-xl sm:w-auto sm:px-6"
        >
          {t('places.saveButton')}
        </Button>
      </form>

      {saved.isPending && <p className="text-sm text-slate-500">{t('common.wait')}</p>}
      {saved.isError && <p className="text-sm text-red-600">{saved.error.message}</p>}
      {saved.data?.length === 0 && (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          {t('places.empty')}
        </p>
      )}

      {saved.data && saved.data.length > 0 && (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {saved.data.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-base font-semibold text-slate-900">{labelFor(item, t)}</p>
                <p className="truncate text-sm text-slate-600">{item.place.address}</p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void navigate('/', { state: { destination: item.place } })}
                  className="min-h-[44px] rounded-lg border border-emerald-600 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50"
                >
                  {t('places.rideHere')}
                </button>
                <button
                  type="button"
                  onClick={() => remove.mutate(item.id)}
                  disabled={remove.isPending}
                  className="min-h-[44px] px-2 text-xs font-semibold text-red-600 hover:underline disabled:opacity-50"
                >
                  {t('places.remove')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function labelFor(item: SavedPlace, t: (key: string) => string): string {
  if (item.label === 'other') return item.name ?? t('places.other')
  return t(`places.${item.label}`)
}
