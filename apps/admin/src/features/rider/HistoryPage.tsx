import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { Button } from '../../shared/ui/Button'
import { riderTripApi } from './api'
import { FareBreakdownCard } from './FareBreakdownCard'
import { formatRiderKm, formatRiderTaka } from './fare'
import { useRiderI18n } from './i18n'
import { useRiderAuthModal, useRiderSession } from './session'

type HistoryFilter = 'all' | 'completed' | 'cancelled'

export function HistoryPage() {
  const { language, t } = useRiderI18n()
  const navigate = useNavigate()
  const session = useRiderSession((s) => s.session)
  const openAuthModal = useRiderAuthModal((s) => s.openModal)
  const [openId, setOpenId] = useState<string | null>(null)
  const [filter, setFilter] = useState<HistoryFilter>('all')

  const history = useQuery({
    queryKey: ['rider', 'history', session?.user.id],
    queryFn: riderTripApi.mine,
    enabled: Boolean(session),
  })

  if (!session) {
    return (
      <section className="mx-auto max-w-lg py-6 sm:py-10">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
          <h1 className="text-xl font-bold text-slate-900">{t('guard.historyTitle')}</h1>
          <p className="text-sm text-slate-600">{t('guard.historySubtitle')}</p>
          <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:justify-center">
            <Button
              type="button"
              className="min-h-[44px] rounded-xl sm:w-auto sm:px-6"
              onClick={() => openAuthModal({ mode: 'login', reason: t('auth.reasonGeneral') })}
            >
              {t('common.signIn')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-[44px] rounded-xl sm:w-auto sm:px-6"
              onClick={() => openAuthModal({ mode: 'signup', reason: t('auth.reasonGeneral') })}
            >
              {t('common.createProfile')}
            </Button>
          </div>
        </div>
      </section>
    )
  }

  const allTrips = history.data ?? []
  const completedTrips = allTrips.filter((trip) => trip.status === 'completed')
  const totalDistanceMeters = completedTrips.reduce((sum, trip) => sum + trip.distanceMeters, 0)
  const totalSpentPoisha = completedTrips.reduce((sum, trip) => sum + trip.fare.total, 0)

  const filteredTrips =
    filter === 'all' ? allTrips : allTrips.filter((trip) => trip.status === filter)

  const rideCountText = new Intl.NumberFormat(language === 'bn' ? 'bn-BD' : 'en-BD').format(
    allTrips.length,
  )

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">{t('history.title')}</h1>
          <p className="text-sm text-slate-600">{t('history.subtitle')}</p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          {(['all', 'completed', 'cancelled'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                filter === tab
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(`history.filter.${tab}`)}
            </button>
          ))}
        </div>
      </header>

      {allTrips.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">{t('history.totalRides')}</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
              {rideCountText}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">{t('history.totalDistance')}</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
              {formatRiderKm(totalDistanceMeters, language)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs text-slate-500">{t('history.totalSpent')}</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
              {formatRiderTaka(totalSpentPoisha, language)}
            </p>
          </div>
        </div>
      )}

      {history.isPending && <p className="text-sm text-slate-500">{t('common.wait')}</p>}
      {history.isError && <p className="text-sm text-red-600">{history.error.message}</p>}
      {!history.isPending && filteredTrips.length === 0 && (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          {t('history.empty')}
        </p>
      )}

      {filteredTrips.length > 0 && (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {filteredTrips.map((trip) => {
            const open = openId === trip.id
            const date = new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-GB', {
              dateStyle: 'medium',
              timeStyle: 'short',
              timeZone: 'Asia/Dhaka',
            }).format(new Date(trip.requestedAt))

            return (
              <div key={trip.id} className="p-4 sm:p-5">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : trip.id)}
                  className="flex min-h-[44px] w-full flex-col gap-2 text-left"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      {date} · {t(`vehicle.${trip.vehicleType}`)} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatRiderKm(trip.distanceMeters, language)}
                      </span>
                    </span>
                    <span
                      className={`font-semibold ${
                        trip.status === 'cancelled' ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {t(`trip.status.${trip.status}`)}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-4">
                    <p className="text-sm font-medium text-slate-900">
                      {trip.pickup.address} → {trip.dropoff.address}
                    </p>
                    <span className="shrink-0 font-mono text-base font-bold tabular-nums text-slate-900">
                      {formatRiderTaka(trip.fare.total, language)}
                    </span>
                  </div>
                </button>

                {open && (
                  <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {trip.driver ? (
                        <p className="text-xs text-slate-600">
                          {trip.driver.name ?? t('trip.driver')} · {trip.driver.plateNumber}
                          {trip.riderRating !== null ? ` · ★ ${trip.riderRating}/5` : ''}
                        </p>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void navigate('/', {
                            state: { pickup: trip.pickup, destination: trip.dropoff },
                          })
                        }
                        className="min-h-[38px] rounded-lg border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50"
                      >
                        {t('history.rebook')}
                      </button>
                    </div>
                    <FareBreakdownCard fare={trip.fare} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
