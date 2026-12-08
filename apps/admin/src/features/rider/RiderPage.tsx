import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router'
import type { DriverSummary, Place, SavedPlace, Trip, VehicleType } from '@choloo/types'
import { Button } from '../../shared/ui/Button'
import { placesApi, riderTripApi } from './api'
import { DhakaMap } from './DhakaMap'
import { FareBreakdownCard } from './FareBreakdownCard'
import type { RouteMetrics } from './GoogleDhakaMap'
import {
  DEFAULT_DHAKA_PICKUP,
  DHAKA_MAP_SPOTS,
  estimateFareBreakdown,
  formatRiderKm,
  formatRiderTaka,
  haversineMeters,
} from './fare'
import { useRiderI18n } from './i18n'
import { formatRoadDuration, useRoadRoute } from './routing'
import { VehiclePicker } from './VehiclePicker'

const CANCELLABLE: Trip['status'][] = ['requested', 'accepted', 'driver_arrived']
const ACTIVE_STATUSES: Trip['status'][] = ['requested', 'accepted', 'driver_arrived', 'in_progress']
const POPULAR_SPOT_IDS = ['gulshan2', 'airport', 'motijheel', 'bashundhara'] as const
type PaymentMethod = 'cash' | 'bkash' | 'nagad'

export function RiderPage() {
  const { language, t } = useRiderI18n()
  const queryClient = useQueryClient()
  const location = useLocation()
  const navState = location.state as { pickup?: Place; destination?: Place } | null

  const [pickup, setPickup] = useState<Place>(navState?.pickup ?? DEFAULT_DHAKA_PICKUP)
  const [destination, setDestination] = useState<Place | undefined>(navState?.destination)
  const [searchText, setSearchText] = useState(navState?.destination?.address ?? '')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [pickMode, setPickMode] = useState<'pickup' | 'dropoff'>('dropoff')
  const [vehicleType, setVehicleType] = useState<VehicleType>('bike')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash')
  const [showEstimateBreakdown, setShowEstimateBreakdown] = useState(false)
  const [activeTripId, setActiveTripId] = useState<string | null>(null)
  const [showFare, setShowFare] = useState(false)
  const [googleRouteMetrics, setGoogleRouteMetrics] = useState<RouteMetrics | null>(null)

  useEffect(() => {
    const trimmed = searchText.trim()
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), 250)
    return () => window.clearTimeout(timer)
  }, [searchText])

  const activeQuery = useQuery({
    queryKey: ['rider', 'active-trip'],
    queryFn: riderTripApi.active,
  })

  const effectiveTripId = activeTripId ?? activeQuery.data?.id ?? null

  const tripQuery = useQuery({
    queryKey: ['rider', 'trip', effectiveTripId],
    queryFn: () => riderTripApi.get(effectiveTripId as string),
    enabled: Boolean(effectiveTripId),
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status && ACTIVE_STATUSES.includes(status) ? 1400 : false
    },
  })

  const savedQuery = useQuery({
    queryKey: ['rider', 'saved-places'],
    queryFn: placesApi.listSaved,
  })

  const searchQuery = useQuery({
    queryKey: ['rider', 'place-search', debouncedQuery],
    queryFn: () => placesApi.search(debouncedQuery, pickup),
    enabled: debouncedQuery.length >= 2 && debouncedQuery !== destination?.address,
  })

  const requestMutation = useMutation({
    mutationFn: riderTripApi.request,
    onSuccess: (created) => {
      setActiveTripId(created.id)
      queryClient.setQueryData(['rider', 'trip', created.id], created)
      void queryClient.invalidateQueries({ queryKey: ['rider', 'history'] })
    },
  })

  const savePlaceMutation = useMutation({
    mutationFn: (label: 'home' | 'work') =>
      placesApi.save({ label, place: destination as Place }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['rider', 'saved-places'] }),
  })

  const cancelMutation = useMutation({
    mutationFn: (id: string) => riderTripApi.cancel(id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['rider', 'trip', updated.id], updated)
      void queryClient.invalidateQueries({ queryKey: ['rider', 'history'] })
    },
  })

  const advanceMutation = useMutation({
    mutationFn: (id: string) => riderTripApi.advance(id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['rider', 'trip', updated.id], updated)
      void queryClient.invalidateQueries({ queryKey: ['rider', 'history'] })
    },
  })

  const activeTrip = tripQuery.data

  function handleMapPick(place: Place) {
    if (pickMode === 'pickup') {
      setPickup(place)
      setPickMode('dropoff')
    } else {
      setDestination(place)
      setSearchText(place.address)
    }
  }

  function handleRefinePlace(target: 'pickup' | 'dropoff', place: Place) {
    if (target === 'pickup') {
      setPickup(place)
    } else {
      setDestination(place)
      setSearchText(place.address)
    }
  }

  function handleSelectDestination(place: Place) {
    setDestination(place)
    setSearchText(place.address)
  }

  function handleSwapRoute() {
    if (!destination) return
    const prevPickup = pickup
    setPickup(destination)
    setDestination(prevPickup)
    setSearchText(prevPickup.address)
  }

  function handleDismissTrip() {
    setActiveTripId(null)
    setShowFare(false)
    queryClient.setQueryData(['rider', 'active-trip'], null)
    void queryClient.invalidateQueries({ queryKey: ['rider', 'active-trip'] })
    void queryClient.invalidateQueries({ queryKey: ['rider', 'history'] })
  }

  const hasGoogleMapsKey = Boolean((import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim())
  const roadRouteQuery = useRoadRoute(pickup, destination, language, !hasGoogleMapsKey)
  const distanceMeters = destination
    ? ((hasGoogleMapsKey ? googleRouteMetrics?.distanceMeters : roadRouteQuery.data?.distanceMeters) ??
      Math.max(800, Math.round(haversineMeters(pickup, destination))))
    : undefined
  const roadDurationSeconds = destination
    ? hasGoogleMapsKey
      ? googleRouteMetrics?.durationSeconds
      : roadRouteQuery.data?.durationSeconds
    : undefined
  const estimatedFare = distanceMeters
    ? estimateFareBreakdown(vehicleType, distanceMeters)
    : undefined

  const popularSpots = DHAKA_MAP_SPOTS.filter((spot) =>
    POPULAR_SPOT_IDS.includes(spot.id as (typeof POPULAR_SPOT_IDS)[number]),
  )

  return (
    <div className="grid items-stretch gap-6 lg:grid-cols-[440px_1fr]">
      <section className="order-2 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:order-1">
        {activeTrip ? (
          <ActiveTripPanel
            trip={activeTrip}
            paymentMethod={paymentMethod}
            showFare={showFare}
            onToggleFare={() => setShowFare((v) => !v)}
            onCancel={() => cancelMutation.mutate(activeTrip.id)}
            cancelling={cancelMutation.isPending}
            onAdvance={() => advanceMutation.mutate(activeTrip.id)}
            advancing={advanceMutation.isPending}
            onDismiss={handleDismissTrip}
          />
        ) : (
          <div className="space-y-4">
            <div className="relative space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-500">
                  {t('trip.pickupLabel')}
                </label>
                <button
                  type="button"
                  onClick={() => setPickMode('pickup')}
                  className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors ${
                    pickMode === 'pickup'
                      ? 'border-emerald-600 bg-emerald-50/40 text-slate-900'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-300'
                  }`}
                >
                  <span className="truncate font-medium">{pickup.address}</span>
                  <span className="ml-2 shrink-0 text-xs font-medium text-emerald-700">
                    {t('map.pickModePickup')}
                  </span>
                </button>
              </div>

              {destination && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSwapRoute}
                    aria-label={t('trip.swapRoute')}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
                  >
                    <span aria-hidden="true">⇅</span>
                    <span>{t('trip.swapRoute')}</span>
                  </button>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="rider-destination-input"
                  className="block text-xs font-medium text-slate-500"
                >
                  {t('trip.dropoffLabel')}
                </label>
                <div className="relative">
                  <input
                    id="rider-destination-input"
                    type="text"
                    value={searchText}
                    onFocus={() => setPickMode('dropoff')}
                    onChange={(e) => {
                      setSearchText(e.target.value)
                      if (!e.target.value.trim()) setDestination(undefined)
                    }}
                    placeholder={t('search.placeholder')}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pr-10 pl-3.5 py-2 text-sm text-slate-900 outline-none transition-colors focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  />
                  {searchText && (
                    <button
                      type="button"
                      aria-label="Clear destination"
                      onClick={() => {
                        setSearchText('')
                        setDestination(undefined)
                      }}
                      className="absolute top-1/2 right-2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {savedQuery.data && savedQuery.data.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {savedQuery.data.map((saved) => (
                      <button
                        key={saved.id}
                        type="button"
                        onClick={() => handleSelectDestination(saved.place)}
                        className="min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-500 hover:bg-emerald-50/50 hover:text-emerald-800"
                      >
                        {formatSavedLabel(saved, t)} · {saved.place.address.split(',')[0]}
                      </button>
                    ))}
                  </div>
                )}

                {debouncedQuery.length >= 2 && debouncedQuery !== destination?.address && (
                  <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                    {searchQuery.isPending && (
                      <p className="px-3.5 py-2.5 text-sm text-slate-500">{t('common.wait')}</p>
                    )}
                    {searchQuery.data?.length === 0 && (
                      <p className="px-3.5 py-2.5 text-sm text-slate-500">{t('search.empty')}</p>
                    )}
                    {searchQuery.data?.map((place) => (
                      <button
                        key={`${place.lat}-${place.lng}-${place.address}`}
                        type="button"
                        onClick={() => handleSelectDestination(place)}
                        className="flex min-h-[44px] w-full items-center px-3.5 py-2 text-left text-sm text-slate-800 hover:bg-slate-50"
                      >
                        {place.address}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {!destination && (
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <p className="text-xs font-medium text-slate-500">
                  {t('trip.popularDestinations')}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {popularSpots.map((spot) => (
                    <button
                      key={spot.id}
                      type="button"
                      onClick={() =>
                        handleSelectDestination({
                          address: spot.address,
                          lat: spot.lat,
                          lng: spot.lng,
                        })
                      }
                      className="flex min-h-[44px] items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs font-medium text-slate-800 transition-colors hover:border-emerald-500 hover:bg-emerald-50/40"
                    >
                      <span className="truncate">
                        {language === 'bn' ? spot.shortLabelBn : spot.shortLabelEn}
                      </span>
                      <span className="ml-2 text-slate-400" aria-hidden="true">
                        →
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {destination && estimatedFare && (
              <div className="space-y-2 border-y border-slate-100 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <button
                    type="button"
                    onClick={() => setShowEstimateBreakdown((v) => !v)}
                    className="font-medium text-slate-800 hover:text-emerald-700"
                  >
                    <span className="font-mono tabular-nums">
                      {formatRiderKm(distanceMeters ?? 0, language)}
                    </span>
                    {roadDurationSeconds ? (
                      <> · {formatRoadDuration(roadDurationSeconds, language)}</>
                    ) : null}{' '}
                    · {t('trip.fareBreakdownToggle')} {showEstimateBreakdown ? '▲' : '▼'}
                  </button>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => savePlaceMutation.mutate('home')}
                      className="min-h-[32px] font-medium text-emerald-700 hover:underline"
                    >
                      {t('places.saveAsHome')}
                    </button>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => savePlaceMutation.mutate('work')}
                      className="min-h-[32px] font-medium text-emerald-700 hover:underline"
                    >
                      {t('places.saveAsWork')}
                    </button>
                  </div>
                </div>
                {showEstimateBreakdown && <FareBreakdownCard fare={estimatedFare} />}
              </div>
            )}

            <VehiclePicker
              value={vehicleType}
              onChange={setVehicleType}
              distanceMeters={distanceMeters}
            />

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-500">{t('trip.paymentMethod')}</p>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
                {(['cash', 'bkash', 'nagad'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                      paymentMethod === method
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t(`trip.pay.${method}`)}
                  </button>
                ))}
              </div>
            </div>

            {requestMutation.error && (
              <p className="text-sm text-red-600">{requestMutation.error.message}</p>
            )}

            <Button
              type="button"
              disabled={!destination}
              loading={requestMutation.isPending}
              className="min-h-[48px] rounded-xl text-base font-semibold active:scale-[0.99]"
              onClick={() => {
                if (!destination) return
                requestMutation.mutate({ pickup, dropoff: destination, vehicleType })
              }}
            >
              {estimatedFare
                ? `${t('trip.request')} · ${formatRiderTaka(estimatedFare.total, language)}`
                : t('trip.request')}
            </Button>
          </div>
        )}
      </section>

      <section className="order-1 flex min-h-[440px] flex-col lg:order-2 lg:min-h-[620px]">
        <DhakaMap
          pickup={activeTrip ? activeTrip.pickup : pickup}
          dropoff={activeTrip ? activeTrip.dropoff : destination}
          pickMode={pickMode}
          onChangePickMode={setPickMode}
          onPickPlace={handleMapPick}
          onRefinePlace={handleRefinePlace}
          onRouteMetrics={setGoogleRouteMetrics}
          tripStatus={activeTrip?.status}
          vehicleType={activeTrip ? activeTrip.vehicleType : vehicleType}
          interactive={!activeTrip}
        />
      </section>
    </div>
  )
}

const TIMELINE_STEPS: Trip['status'][] = ['requested', 'accepted', 'driver_arrived', 'in_progress']

function ActiveTripPanel({
  trip,
  paymentMethod,
  showFare,
  onToggleFare,
  onCancel,
  cancelling,
  onAdvance,
  advancing,
  onDismiss,
}: {
  trip: Trip
  paymentMethod: PaymentMethod
  showFare: boolean
  onToggleFare: () => void
  onCancel: () => void
  cancelling: boolean
  onAdvance: () => void
  advancing: boolean
  onDismiss: () => void
}) {
  const { language, t } = useRiderI18n()
  const [contactFeedback, setContactFeedback] = useState<string | null>(null)
  const [showReplies, setShowReplies] = useState(false)

  const finished = trip.status === 'completed' || trip.status === 'cancelled'
  const needsRating = trip.status === 'completed' && trip.riderRating === null
  const currentStepIndex =
    trip.status === 'completed' ? TIMELINE_STEPS.length : TIMELINE_STEPS.indexOf(trip.status)

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-xs font-medium text-slate-500">
          {t(`vehicle.${trip.vehicleType}`)} ·{' '}
          <span className="font-mono tabular-nums">
            {formatRiderKm(trip.distanceMeters, language)}
          </span>{' '}
          · {t(`trip.pay.${paymentMethod}`)}
        </p>
        <h2 className="text-2xl font-bold text-slate-900">{t(`trip.status.${trip.status}`)}</h2>
      </div>

      {trip.status !== 'cancelled' && (
        <div className="grid grid-cols-4 gap-2 pt-1">
          {TIMELINE_STEPS.map((step, index) => {
            const reached = index <= currentStepIndex
            return (
              <div key={step} className="space-y-1.5">
                <div
                  className={`h-1.5 w-full rounded-full transition-colors ${
                    reached ? 'bg-emerald-600' : 'bg-slate-200'
                  }`}
                />
                <p
                  className={`text-[11px] font-medium ${
                    reached ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  {t(`trip.step.${step}`)}
                </p>
              </div>
            )
          })}
        </div>
      )}

      {trip.driver && trip.status !== 'cancelled' && (
        <div className="space-y-2.5">
          <DriverCard driver={trip.driver} />
          {!finished && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowReplies(false)
                  setContactFeedback(t('trip.callNotice'))
                }}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                {t('trip.callDriver')}
              </button>
              <button
                type="button"
                onClick={() => setShowReplies((v) => !v)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                {t('trip.messageDriver')}
              </button>
            </div>
          )}
          {showReplies && !finished && (
            <div className="flex flex-wrap gap-2">
              {[t('trip.quickReply1'), t('trip.quickReply2')].map((reply) => (
                <button
                  key={reply}
                  type="button"
                  onClick={() => {
                    setContactFeedback(t('trip.messageSent', { text: reply }))
                    setShowReplies(false)
                  }}
                  className="min-h-[36px] rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100/70"
                >
                  {reply}
                </button>
              ))}
            </div>
          )}
          {contactFeedback && <p className="text-xs text-emerald-700">{contactFeedback}</p>}
        </div>
      )}

      <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm">
        <p className="font-medium text-slate-900">{trip.pickup.address}</p>
        <p className="text-slate-600">→ {trip.dropoff.address}</p>
      </div>

      <div>
        <button
          type="button"
          onClick={onToggleFare}
          className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
        >
          <span className="font-mono tabular-nums">
            {t(trip.status === 'completed' ? 'trip.fareFinal' : 'trip.fare', {
              fare: formatRiderTaka(trip.fare.total, language),
            })}
          </span>
          <span className="text-xs font-medium text-emerald-700">
            {t('trip.fareBreakdownToggle')} {showFare ? '▲' : '▼'}
          </span>
        </button>
        {showFare && (
          <div className="mt-2">
            <FareBreakdownCard fare={trip.fare} />
          </div>
        )}
      </div>

      {!finished && (
        <div className="space-y-2.5 pt-1">
          <Button
            type="button"
            onClick={onAdvance}
            loading={advancing}
            className="min-h-[44px] rounded-xl"
          >
            {t('trip.nextStep')}
          </Button>
          {CANCELLABLE.includes(trip.status) && (
            <Button
              type="button"
              variant="secondary"
              onClick={onCancel}
              loading={cancelling}
              className="min-h-[44px] rounded-xl"
            >
              {t('trip.cancel')}
            </Button>
          )}
        </div>
      )}

      {needsRating ? (
        <RatingPanel trip={trip} onDone={onDismiss} />
      ) : (
        finished && (
          <Button type="button" onClick={onDismiss} className="min-h-[44px] rounded-xl">
            {t('trip.done')}
          </Button>
        )
      )}
    </div>
  )
}

function DriverCard({ driver }: { driver: DriverSummary }) {
  const { t } = useRiderI18n()
  const initial = (driver.name ?? '?').slice(0, 1)
  const vehicle = [driver.vehicleColor, driver.vehicleModel].filter(Boolean).join(' ')

  return (
    <div className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-white p-3.5">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-lg font-bold text-white">
        {initial}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-slate-900">{driver.name ?? t('trip.driver')}</p>
        <p className="text-xs text-slate-600">
          {driver.rating !== null
            ? `★ ${driver.rating.toFixed(1)} (${driver.ratingCount})`
            : t('trip.newDriver')}
          {vehicle ? ` · ${vehicle}` : ''}
        </p>
      </div>
      <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-slate-800">
        {driver.plateNumber}
      </span>
    </div>
  )
}

function RatingPanel({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const { t } = useRiderI18n()
  const queryClient = useQueryClient()
  const [score, setScore] = useState(0)
  const [comment, setComment] = useState('')

  const rate = useMutation({
    mutationFn: () =>
      riderTripApi.rate(trip.id, {
        score,
        ...(comment.trim() ? { comment: comment.trim() } : {}),
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['rider', 'trip', updated.id], updated)
      onDone()
    },
  })

  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <p className="text-center text-base font-semibold text-slate-900">
        {t('rating.title', { name: trip.driver?.name ?? t('trip.driver') })}
      </p>
      <div className="flex justify-center gap-2">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            aria-label={`${star} star`}
            onClick={() => setScore(star)}
            className={`min-h-[44px] min-w-[44px] rounded-lg text-2xl transition-transform hover:scale-110 ${
              star <= score ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'
            }`}
          >
            ★
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder={t('rating.commentPlaceholder')}
        maxLength={500}
        rows={2}
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
      />
      <Button
        type="button"
        disabled={score === 0}
        loading={rate.isPending}
        onClick={() => rate.mutate()}
        className="min-h-[44px] rounded-xl"
      >
        {t('rating.submit')}
      </Button>
      <Button
        type="button"
        variant="secondary"
        onClick={onDone}
        className="min-h-[44px] rounded-xl"
      >
        {t('rating.skip')}
      </Button>
    </div>
  )
}

function formatSavedLabel(saved: SavedPlace, t: (key: string) => string): string {
  if (saved.label === 'other') return saved.name ?? t('places.other')
  return t(`places.${saved.label}`)
}
