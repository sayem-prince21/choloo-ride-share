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
  estimateFareBreakdown,
  formatRiderKm,
  formatRiderTaka,
  haversineMeters,
  nearestDhakaArea,
} from './fare'
import { useRiderI18n } from './i18n'
import { useRiderRouteStore } from './routeStore'
import { formatRoadDuration, reverseGeocodeDhaka, useRoadRoute } from './routing'
import { useRiderAuthModal, useRiderSession } from './session'
import { useTripProgress } from './useTripProgress'
import { VehiclePicker } from './VehiclePicker'

const CANCELLABLE: Trip['status'][] = ['requested', 'accepted', 'driver_arrived']
const ACTIVE_STATUSES: Trip['status'][] = ['requested', 'accepted', 'driver_arrived', 'in_progress']
type PaymentMethod = 'cash' | 'bkash' | 'nagad'

export function RiderPage() {
  const { language, t } = useRiderI18n()
  const queryClient = useQueryClient()
  const location = useLocation()
  const session = useRiderSession((s) => s.session)
  const openAuthModal = useRiderAuthModal((s) => s.openModal)
  const navState = location.state as { pickup?: Place; destination?: Place } | null

  const pickup = useRiderRouteStore((s) => s.pickup)
  const destination = useRiderRouteStore((s) => s.destination)
  const searchText = useRiderRouteStore((s) => s.searchText)
  const pickMode = useRiderRouteStore((s) => s.pickMode)
  const setPickup = useRiderRouteStore((s) => s.setPickup)
  const setDestination = useRiderRouteStore((s) => s.setDestination)
  const setSearchText = useRiderRouteStore((s) => s.setSearchText)
  const setPickMode = useRiderRouteStore((s) => s.setPickMode)
  const selectDestination = useRiderRouteStore((s) => s.selectDestination)
  const clearDestination = useRiderRouteStore((s) => s.clearDestination)
  const swapRoute = useRiderRouteStore((s) => s.swapRoute)
  const hydrateFromNav = useRiderRouteStore((s) => s.hydrateFromNav)
  const autoLocateAttempted = useRiderRouteStore((s) => s.autoLocateAttempted)
  const markAutoLocateAttempted = useRiderRouteStore((s) => s.markAutoLocateAttempted)

  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [destinationInputFocused, setDestinationInputFocused] = useState(false)
  const [vehicleType, setVehicleType] = useState<VehicleType>('bike')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash')
  const [showEstimateBreakdown, setShowEstimateBreakdown] = useState(false)
  const [activeTripId, setActiveTripId] = useState<string | null>(null)
  const [showFare, setShowFare] = useState(false)
  const [googleRouteMetrics, setGoogleRouteMetrics] = useState<RouteMetrics | null>(null)
  const [gpsSnappedProgress, setGpsSnappedProgress] = useState<number | null>(null)

  useEffect(() => {
    if (navState?.pickup || navState?.destination) {
      hydrateFromNav(navState)
    }
  }, [navState, hydrateFromNav])

  useEffect(() => {
    if (autoLocateAttempted || navState?.pickup || !navigator.geolocation) return
    markAutoLocateAttempted()
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (useRiderRouteStore.getState().hasManuallyPickedPickup) return
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        }
        const inBangladesh =
          coords.lat >= 20.5 && coords.lat <= 26.8 && coords.lng >= 88.0 && coords.lng <= 92.7
        if (!inBangladesh) return
        useRiderRouteStore.getState().setPickup(
          { ...coords, address: nearestDhakaArea(coords, language) },
          false,
        )
        void reverseGeocodeDhaka(coords, language).then((address) => {
          if (useRiderRouteStore.getState().hasManuallyPickedPickup) return
          useRiderRouteStore.getState().setPickup({ ...coords, address }, false)
        })
      },
      () => {
        // Keep the default Dhaka pickup silently if location access is unavailable or denied.
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 60000 },
    )
  }, [autoLocateAttempted, markAutoLocateAttempted, navState?.pickup, language])

  useEffect(() => {
    const trimmed = searchText.trim()
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), 250)
    return () => window.clearTimeout(timer)
  }, [searchText])

  const activeQuery = useQuery({
    queryKey: ['rider', 'active-trip', session?.user.id],
    queryFn: riderTripApi.active,
    enabled: Boolean(session),
  })

  const effectiveTripId = session ? (activeTripId ?? activeQuery.data?.id ?? null) : null

  const tripQuery = useQuery({
    queryKey: ['rider', 'trip', effectiveTripId],
    queryFn: () => riderTripApi.get(effectiveTripId as string),
    enabled: Boolean(session && effectiveTripId),
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status && ACTIVE_STATUSES.includes(status) ? 1400 : false
    },
  })

  const savedQuery = useQuery({
    queryKey: ['rider', 'saved-places', session?.user.id],
    queryFn: placesApi.listSaved,
    enabled: Boolean(session),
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

  const activeTrip = session ? tripQuery.data : undefined
  const tripProgress = useTripProgress(activeTrip?.id, activeTrip?.status)
  const displayProgress =
    activeTrip?.status === 'in_progress' && tripProgress.useLiveGps && gpsSnappedProgress !== null
      ? gpsSnappedProgress
      : tripProgress.progress

  function handleSavePlace(label: 'home' | 'work') {
    if (!destination) return
    if (!session) {
      openAuthModal({
        mode: 'login',
        reason: t('auth.reasonSavePlace'),
        onSuccess: () => savePlaceMutation.mutate(label),
      })
      return
    }
    savePlaceMutation.mutate(label)
  }

  function handleRequestRide() {
    if (!destination) return
    if (!session) {
      openAuthModal({
        mode: 'login',
        reason: t('auth.reasonBookRide'),
        onSuccess: () => requestMutation.mutate({ pickup, dropoff: destination, vehicleType }),
      })
      return
    }
    requestMutation.mutate({ pickup, dropoff: destination, vehicleType })
  }

  function handleMapPick(place: Place) {
    if (pickMode === 'pickup') {
      setPickup(place)
      setPickMode('dropoff')
    } else {
      selectDestination(place)
    }
  }

  function handleRefinePlace(target: 'pickup' | 'dropoff', place: Place) {
    if (target === 'pickup') {
      setPickup(place)
    } else {
      selectDestination(place)
    }
  }

  function handleSelectDestination(place: Place) {
    selectDestination(place)
  }

  function handleSwapRoute() {
    swapRoute()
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
    ? (googleRouteMetrics?.distanceMeters ??
      roadRouteQuery.data?.distanceMeters ??
      Math.max(800, Math.round(haversineMeters(pickup, destination))))
    : undefined
  const roadDurationSeconds = destination
    ? (googleRouteMetrics?.durationSeconds ?? roadRouteQuery.data?.durationSeconds)
    : undefined
  const estimatedFare = distanceMeters
    ? estimateFareBreakdown(vehicleType, distanceMeters)
    : undefined

  return (
    <div className="grid items-stretch gap-4 lg:grid-cols-[440px_1fr] lg:gap-6">
      <section className="order-2 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:order-1">
        {activeTrip ? (
          <ActiveTripPanel
            trip={activeTrip}
            paymentMethod={paymentMethod}
            liveProgress={displayProgress}
            routeDurationSeconds={googleRouteMetrics?.durationSeconds}
            useLiveGps={tripProgress.useLiveGps}
            gpsErrorKey={tripProgress.gpsErrorKey}
            onToggleLiveGps={tripProgress.toggleLiveGps}
            showFare={showFare}
            onToggleFare={() => setShowFare((v) => !v)}
            onCancel={() => cancelMutation.mutate(activeTrip.id)}
            cancelling={cancelMutation.isPending}
            onAdvance={() => advanceMutation.mutate(activeTrip.id)}
            advancing={advanceMutation.isPending}
            onDismiss={handleDismissTrip}
          />
        ) : (
          <div className="space-y-3.5 sm:space-y-4">
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="min-w-0 space-y-1">
                  <label className="block text-xs font-medium text-slate-500">
                    {t('trip.pickupLabel')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setPickMode('pickup')}
                    title={pickup.address}
                    className={`flex min-h-[44px] w-full min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors ${
                      pickMode === 'pickup'
                        ? 'border-emerald-600 bg-emerald-50/40 text-slate-900'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full bg-emerald-600"
                    />
                    <span className="truncate font-medium">{pickup.address}</span>
                  </button>
                </div>

                <div className="min-w-0 space-y-1">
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
                      onFocus={() => {
                        setPickMode('dropoff')
                        setDestinationInputFocused(true)
                      }}
                      onBlur={() => {
                        window.setTimeout(() => setDestinationInputFocused(false), 150)
                      }}
                      onChange={(e) => {
                        setSearchText(e.target.value)
                        if (!e.target.value.trim()) setDestination(undefined)
                      }}
                      placeholder={t('search.placeholder')}
                      className={`min-h-[44px] w-full rounded-xl border bg-white py-2 pl-3 text-sm text-slate-900 outline-none transition-colors focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 ${
                        searchText ? 'pr-9' : 'pr-3'
                      } ${
                        pickMode === 'dropoff'
                          ? 'border-emerald-600'
                          : 'border-slate-300'
                      }`}
                    />
                    {searchText && (
                      <button
                        type="button"
                        aria-label="Clear destination"
                        onClick={() => clearDestination()}
                        className="absolute top-1/2 right-1 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {destination && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSwapRoute}
                    aria-label={t('trip.swapRoute')}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
                  >
                    <span aria-hidden="true">⇄</span>
                    <span>{t('trip.swapRoute')}</span>
                  </button>
                </div>
              )}

              {savedQuery.data && savedQuery.data.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-0.5">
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

              {destinationInputFocused &&
                debouncedQuery.length >= 2 &&
                debouncedQuery !== destination?.address && (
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
                      onClick={() => handleSavePlace('home')}
                      className="min-h-[32px] font-medium text-emerald-700 hover:underline"
                    >
                      {t('places.saveAsHome')}
                    </button>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSavePlace('work')}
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

            <div className="space-y-1.5">
              <Button
                type="button"
                disabled={!destination}
                loading={requestMutation.isPending}
                className="min-h-[48px] rounded-xl text-base font-semibold active:scale-[0.99]"
                onClick={handleRequestRide}
              >
                {estimatedFare
                  ? `${t('trip.request')} · ${formatRiderTaka(estimatedFare.total, language)}`
                  : t('trip.request')}
              </Button>
              {!session && destination && (
                <p className="text-center text-xs text-slate-500">{t('trip.requestGuestHint')}</p>
              )}
            </div>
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
          onLiveProgressChange={setGpsSnappedProgress}
          tripStatus={activeTrip?.status}
          liveProgress={tripProgress.progress}
          useLiveGps={tripProgress.useLiveGps}
          gpsCoords={tripProgress.gpsCoords}
          gpsErrorKey={tripProgress.gpsErrorKey}
          onToggleLiveGps={tripProgress.toggleLiveGps}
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
  liveProgress,
  routeDurationSeconds,
  useLiveGps,
  gpsErrorKey,
  onToggleLiveGps,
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
  liveProgress: number
  routeDurationSeconds?: number
  useLiveGps: boolean
  gpsErrorKey: string | null
  onToggleLiveGps: () => void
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

  const traveledMeters = Math.round(trip.distanceMeters * liveProgress)
  const remainingMeters = Math.max(0, trip.distanceMeters - traveledMeters)
  const progressPct =
    trip.status === 'completed' ? 100 : Math.min(100, Math.max(0, Math.round(liveProgress * 100)))
  const estimatedDurationSec =
    routeDurationSeconds ?? Math.max(180, Math.round(trip.distanceMeters / 6.2))
  const remainingSec = Math.max(60, Math.round(estimatedDurationSec * (1 - liveProgress)))
  const pctText = new Intl.NumberFormat(language === 'bn' ? 'bn-BD' : 'en-BD').format(progressPct)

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

      {(trip.status === 'in_progress' || trip.status === 'completed') && (
        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-emerald-900">
              {trip.status === 'completed'
                ? t('trip.completedSummary', { dist: formatRiderKm(trip.distanceMeters, language) })
                : t('trip.progressPercent', { pct: pctText })}
            </span>
            {trip.status === 'in_progress' && (
              <button
                type="button"
                onClick={onToggleLiveGps}
                className={`min-h-[30px] rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                  useLiveGps
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50'
                }`}
              >
                {useLiveGps ? t('trip.liveGpsOn') : t('trip.liveGpsOff')}
              </button>
            )}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100">
            <div
              className="h-full w-full origin-left rounded-full bg-emerald-600 transition-transform duration-150"
              style={{ transform: `scaleX(${progressPct / 100})` }}
            />
          </div>
          {trip.status === 'in_progress' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
              <span className="font-mono tabular-nums">
                {t('trip.traveled', { dist: formatRiderKm(traveledMeters, language) })} ·{' '}
                {t('trip.remaining', { dist: formatRiderKm(remainingMeters, language) })}
              </span>
              <span className="font-medium text-emerald-800">
                {t('trip.etaLeft', { eta: formatRoadDuration(remainingSec, language) })}
              </span>
            </div>
          )}
          {gpsErrorKey && <p className="text-[11px] text-amber-800">{t(gpsErrorKey)}</p>}
        </div>
      )}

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
