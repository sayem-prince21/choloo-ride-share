import { useEffect, useRef, useState } from 'react'
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps'
import type { MapMouseEvent } from '@vis.gl/react-google-maps'
import type { Place, TripStatus, VehicleType } from '@choloo/types'
import {
  DHAKA_MAP_SPOTS,
  estimateFareBreakdown,
  formatRiderKm,
  formatRiderTaka,
  haversineMeters,
  nearestDhakaArea,
} from './fare'
import { useRiderI18n } from './i18n'
import {
  computeHeadingDeg,
  formatRoadDuration,
  reverseGeocodeDhaka,
  snapPointToPath,
  splitPathAtProgress,
} from './routing'

export interface RouteMetrics {
  distanceMeters: number
  durationSeconds: number
}

interface GoogleDhakaMapProps {
  apiKey: string
  mapId?: string
  pickup: Place
  dropoff?: Place
  pickMode?: 'pickup' | 'dropoff'
  onChangePickMode?: (mode: 'pickup' | 'dropoff') => void
  onPickPlace?: (place: Place) => void
  onRefinePlace?: (target: 'pickup' | 'dropoff', place: Place) => void
  onRouteMetrics?: (metrics: RouteMetrics | null) => void
  onLiveProgressChange?: (progress: number) => void
  onFallback?: () => void
  tripStatus?: TripStatus
  liveProgress?: number
  useLiveGps?: boolean
  gpsCoords?: [number, number] | null
  gpsErrorKey?: string | null
  onToggleLiveGps?: () => void
  vehicleType?: VehicleType
  interactive?: boolean
}

interface ComputedRouteState {
  requestKey: string
  distanceMeters: number
  durationSeconds: number
  pathCoords: [number, number][]
  steps: Array<{ instruction: string; distanceMeters: number }>
  error: string | null
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>

function RouteLayer({
  pickup,
  dropoff,
  tripStatus,
  vehicleType,
  onRouteResolved,
}: {
  pickup: Place
  dropoff?: Place
  tripStatus?: TripStatus
  vehicleType: VehicleType
  onRouteResolved: (state: ComputedRouteState | null) => void
}) {
  const map = useMap()
  const routesLib = useMapsLibrary('routes')

  const polylinesRef = useRef<google.maps.Polyline[]>([])
  const lastFetchedKeyRef = useRef<string | null>(null)
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null)
  const onRouteResolvedRef = useRef(onRouteResolved)

  useEffect(() => {
    onRouteResolvedRef.current = onRouteResolved
  })

  const originLat = pickup.lat
  const originLng = pickup.lng
  const destLat = dropoff?.lat
  const destLng = dropoff?.lng
  const travelMode: google.maps.TravelModeString =
    vehicleType === 'bike' ? 'TWO_WHEELER' : 'DRIVING'

  const hideBasePolyline =
    tripStatus === 'in_progress' || tripStatus === 'completed' || tripStatus === 'accepted'

  useEffect(() => {
    if (destLat == null || destLng == null) {
      polylinesRef.current.forEach((p) => p.setMap(null))
      polylinesRef.current = []
      lastFetchedKeyRef.current = null
      inFlightRef.current = null
      map?.panTo({ lat: originLat, lng: originLng })
      return
    }

    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null))
      return
    }

    const requestKey = `${originLat.toFixed(5)},${originLng.toFixed(5)}->${destLat.toFixed(5)},${destLng.toFixed(5)}:${travelMode}`
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        p.setMap(hideBasePolyline ? null : map)
      })
      return
    }

    let cancelled = false
    const reusesInFlight = inFlightRef.current?.key === requestKey
    let activePromise: ComputeRoutesPromise

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null))
      polylinesRef.current = []
      lastFetchedKeyRef.current = null

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      }
      activePromise = routesLib.Route.computeRoutes(request)
      inFlightRef.current = { key: requestKey, promise: activePromise }
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null
        }
        lastFetchedKeyRef.current = requestKey

        if (!routes || routes.length === 0) {
          onRouteResolvedRef.current({
            requestKey,
            distanceMeters: Math.max(
              800,
              Math.round(
                haversineMeters(
                  { lat: originLat, lng: originLng },
                  { lat: destLat, lng: destLng },
                ),
              ),
            ),
            durationSeconds: 300,
            pathCoords: [],
            steps: [],
            error: 'No road route found between these points.',
          })
          return
        }

        const primaryRoute = routes[0]!
        const newPolylines = primaryRoute.createPolylines()
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#059669',
            strokeOpacity: tripStatus === 'requested' ? 0.72 : 0.94,
            strokeWeight: 6,
          })
          polyline.setMap(hideBasePolyline ? null : map)
        })
        polylinesRef.current = newPolylines

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 48)
        }

        const pathCoords: [number, number][] = (primaryRoute.path ?? []).map((pt) => [
          pt.lat,
          pt.lng,
        ])
        const steps =
          primaryRoute.legs?.[0]?.steps
            ?.filter((step) => Boolean(step.instructions?.trim()))
            .slice(0, 12)
            .map((step) => ({
              instruction: step.instructions?.trim() ?? '',
              distanceMeters: Math.round(step.distanceMeters ?? 0),
            })) ?? []

        onRouteResolvedRef.current({
          requestKey,
          distanceMeters: Math.max(500, Math.round(primaryRoute.distanceMeters ?? 1000)),
          durationSeconds: Math.max(
            60,
            Math.round((primaryRoute.durationMillis ?? 300_000) / 1000),
          ),
          pathCoords,
          steps,
          error: null,
        })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null
        }
        lastFetchedKeyRef.current = requestKey
        console.error('Failed to compute Google Maps road route:', err)
        onRouteResolvedRef.current({
          requestKey,
          distanceMeters: Math.max(
            800,
            Math.round(
              haversineMeters(
                { lat: originLat, lng: originLng },
                { lat: destLat, lng: destLng },
              ),
            ),
          ),
          durationSeconds: 300,
          pathCoords: [],
          steps: [],
          error:
            err instanceof Error
              ? err.message
              : 'Unable to load route data. Please check your network or API quota.',
        })
      })

    return () => {
      cancelled = true
    }
  }, [routesLib, map, originLat, originLng, destLat, destLng, travelMode, tripStatus, hideBasePolyline])

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null))
      polylinesRef.current = []
    }
  }, [])

  return null
}

function ProgressPolylineLayer({
  pickup,
  pathCoords,
  tripStatus,
  effectiveProgress,
  followVehicle,
  driverCoords,
}: {
  pickup: Place
  pathCoords: [number, number][]
  tripStatus?: TripStatus
  effectiveProgress: number
  followVehicle: boolean
  driverCoords: google.maps.LatLngLiteral | null
}) {
  const map = useMap()
  const traveledRef = useRef<google.maps.Polyline | null>(null)
  const remainingRef = useRef<google.maps.Polyline | null>(null)

  useEffect(() => {
    if (!map) return

    const ensurePolyline = (
      ref: React.MutableRefObject<google.maps.Polyline | null>,
      options: google.maps.PolylineOptions,
    ) => {
      if (!ref.current) {
        ref.current = new google.maps.Polyline(options)
      } else {
        ref.current.setOptions(options)
      }
      if (ref.current.getMap() !== map) ref.current.setMap(map)
    }

    const hideAll = () => {
      traveledRef.current?.setMap(null)
      remainingRef.current?.setMap(null)
    }

    if (pathCoords.length < 2) {
      hideAll()
      return
    }

    if (tripStatus === 'in_progress') {
      const split = splitPathAtProgress(pathCoords, effectiveProgress)
      if (!split) {
        hideAll()
        return
      }
      ensurePolyline(remainingRef, {
        path: split.remaining.map(([lat, lng]) => ({ lat, lng })),
        strokeColor: '#64748b',
        strokeOpacity: 0.65,
        strokeWeight: 5,
        zIndex: 2,
      })
      ensurePolyline(traveledRef, {
        path: split.traveled.map(([lat, lng]) => ({ lat, lng })),
        strokeColor: '#059669',
        strokeOpacity: 1,
        strokeWeight: 7,
        zIndex: 3,
      })
    } else if (tripStatus === 'completed') {
      remainingRef.current?.setMap(null)
      ensurePolyline(traveledRef, {
        path: pathCoords.map(([lat, lng]) => ({ lat, lng })),
        strokeColor: '#059669',
        strokeOpacity: 1,
        strokeWeight: 7,
        zIndex: 3,
      })
    } else if (tripStatus === 'accepted') {
      const startLat = pickup.lat - 0.0062
      const startLng = pickup.lng - 0.0068
      const approachLat = startLat + (pickup.lat - startLat) * effectiveProgress
      const approachLng = startLng + (pickup.lng - startLng) * effectiveProgress
      ensurePolyline(remainingRef, {
        path: pathCoords.map(([lat, lng]) => ({ lat, lng })),
        strokeColor: '#64748b',
        strokeOpacity: 0.65,
        strokeWeight: 5,
        zIndex: 2,
      })
      ensurePolyline(traveledRef, {
        path: [
          { lat: startLat, lng: startLng },
          { lat: approachLat, lng: approachLng },
        ],
        strokeColor: '#059669',
        strokeOpacity: 0.9,
        strokeWeight: 5,
        zIndex: 3,
      })
    } else {
      hideAll()
    }

    if (followVehicle && driverCoords && (tripStatus === 'in_progress' || tripStatus === 'accepted')) {
      map.panTo(driverCoords)
    }
  }, [map, pickup.lat, pickup.lng, pathCoords, tripStatus, effectiveProgress, followVehicle, driverCoords])

  useEffect(() => {
    return () => {
      traveledRef.current?.setMap(null)
      traveledRef.current = null
      remainingRef.current?.setMap(null)
      remainingRef.current = null
    }
  }, [])

  return null
}

function MapControlButtons({
  pickup,
  dropoff,
  interactive,
  onLocatePickup,
  onFitRoute,
}: {
  pickup: Place
  dropoff?: Place
  interactive: boolean
  onLocatePickup: (place: Place) => void
  onFitRoute: () => void
}) {
  const map = useMap()
  const { language, t } = useRiderI18n()
  const [locating, setLocating] = useState(false)

  function handleZoom(delta: number) {
    if (!map) return
    const current = map.getZoom() ?? 14
    map.setZoom(current + delta)
  }

  function handleFit() {
    if (!map) return
    onFitRoute()
    if (dropoff) {
      const bounds = new google.maps.LatLngBounds()
      bounds.extend({ lat: pickup.lat, lng: pickup.lng })
      bounds.extend({ lat: dropoff.lat, lng: dropoff.lng })
      map.fitBounds(bounds, 56)
    } else {
      map.panTo({ lat: pickup.lat, lng: pickup.lng })
      map.setZoom(14)
    }
  }

  function handleLocate() {
    if (!navigator.geolocation) return
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        }
        map?.panTo(coords)
        map?.setZoom(15)
        if (interactive) {
          onLocatePickup({ ...coords, address: nearestDhakaArea(coords, language) })
          void reverseGeocodeDhaka(coords, language).then((address) => {
            onLocatePickup({ ...coords, address })
          })
        }
      },
      () => {
        setLocating(false)
        map?.panTo({ lat: pickup.lat, lng: pickup.lng })
      },
      { enableHighAccuracy: true, timeout: 5000 },
    )
  }

  return (
    <div className="absolute top-3 right-3 z-10 flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-xs backdrop-blur-sm">
      <button
        type="button"
        aria-label={t('map.zoomIn')}
        onClick={() => handleZoom(1)}
        className="flex h-9 w-9 items-center justify-center border-b border-slate-200 text-base font-semibold text-slate-700 hover:bg-slate-50"
      >
        +
      </button>
      <button
        type="button"
        aria-label={t('map.zoomOut')}
        onClick={() => handleZoom(-1)}
        className="flex h-9 w-9 items-center justify-center border-b border-slate-200 text-base font-semibold text-slate-700 hover:bg-slate-50"
      >
        −
      </button>
      <button
        type="button"
        aria-label={t('map.resetView')}
        title={t('map.resetView')}
        onClick={handleFit}
        className="flex h-9 w-9 items-center justify-center border-b border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
      >
        ⌖
      </button>
      <button
        type="button"
        aria-label={t('map.myLocation')}
        title={t('map.myLocation')}
        onClick={handleLocate}
        disabled={locating}
        className="flex h-9 w-9 items-center justify-center text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
      >
        {locating ? '…' : '◎'}
      </button>
    </div>
  )
}

function MapCapabilityWatcher({
  onCapabilityChange,
  onFallback,
}: {
  onCapabilityChange: (available: boolean) => void
  onFallback?: () => void
}) {
  const map = useMap()
  const onCapabilityChangeRef = useRef(onCapabilityChange)
  const onFallbackRef = useRef(onFallback)

  useEffect(() => {
    onCapabilityChangeRef.current = onCapabilityChange
    onFallbackRef.current = onFallback
  })

  useEffect(() => {
    const win = window as Window & { gm_authFailure?: () => void }
    const prevAuthFailure = win.gm_authFailure
    win.gm_authFailure = () => {
      prevAuthFailure?.()
      onCapabilityChangeRef.current(false)
      onFallbackRef.current?.()
    }
    return () => {
      win.gm_authFailure = prevAuthFailure
    }
  }, [])

  useEffect(() => {
    if (!map) return
    let resolved = false

    const syncCapabilities = () => {
      const available = Boolean(map.getMapCapabilities()?.isAdvancedMarkersAvailable)
      onCapabilityChangeRef.current(available)
      if (available) {
        resolved = true
      }
    }

    syncCapabilities()
    const capListener = map.addListener('mapcapabilities_changed', syncCapabilities)
    const fallbackTimer = window.setTimeout(() => {
      if (!resolved && !map.getMapCapabilities()?.isAdvancedMarkersAvailable) {
        onFallbackRef.current?.()
      }
    }, 3000)

    return () => {
      capListener.remove()
      window.clearTimeout(fallbackTimer)
    }
  }, [map])

  return null
}

export function GoogleDhakaMap({
  apiKey,
  mapId = 'DEMO_MAP_ID',
  pickup,
  dropoff,
  pickMode = 'dropoff',
  onChangePickMode,
  onPickPlace,
  onRefinePlace,
  onRouteMetrics,
  onLiveProgressChange,
  onFallback,
  tripStatus,
  liveProgress = 0,
  useLiveGps = false,
  gpsCoords = null,
  gpsErrorKey = null,
  onToggleLiveGps,
  vehicleType = 'bike',
  interactive = true,
}: GoogleDhakaMapProps) {
  const { language, t } = useRiderI18n()
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap')
  const [showDirections, setShowDirections] = useState(false)
  const [followVehicle, setFollowVehicle] = useState(true)
  const [routeState, setRouteState] = useState<ComputedRouteState | null>(null)
  const [advancedMarkersReady, setAdvancedMarkersReady] = useState(false)

  const onRouteMetricsRef = useRef(onRouteMetrics)
  const onLiveProgressChangeRef = useRef(onLiveProgressChange)
  useEffect(() => {
    onRouteMetricsRef.current = onRouteMetrics
    onLiveProgressChangeRef.current = onLiveProgressChange
  })

  const travelMode: google.maps.TravelModeString =
    vehicleType === 'bike' ? 'TWO_WHEELER' : 'DRIVING'
  const activeRequestKey = dropoff
    ? `${pickup.lat.toFixed(5)},${pickup.lng.toFixed(5)}->${dropoff.lat.toFixed(5)},${dropoff.lng.toFixed(5)}:${travelMode}`
    : null

  const activeRoute =
    activeRequestKey && routeState?.requestKey === activeRequestKey ? routeState : null
  const isComputingRoute = Boolean(activeRequestKey && !activeRoute)

  const routePath: [number, number][] = dropoff
    ? activeRoute && activeRoute.pathCoords.length >= 2
      ? activeRoute.pathCoords
      : [
          [pickup.lat, pickup.lng],
          [dropoff.lat, dropoff.lng],
        ]
    : []

  const effectiveProgress =
    tripStatus === 'in_progress' && useLiveGps && gpsCoords && routePath.length >= 2
      ? snapPointToPath(routePath, gpsCoords)
      : liveProgress

  useEffect(() => {
    if (tripStatus === 'in_progress' && useLiveGps && gpsCoords) {
      onLiveProgressChangeRef.current?.(effectiveProgress)
    }
  }, [tripStatus, useLiveGps, gpsCoords, effectiveProgress])

  useEffect(() => {
    if (!dropoff) {
      onRouteMetricsRef.current?.(null)
      return
    }
    if (activeRoute) {
      onRouteMetricsRef.current?.({
        distanceMeters: activeRoute.distanceMeters,
        durationSeconds: activeRoute.durationSeconds,
      })
    }
  }, [dropoff, activeRoute])

  const approachStart: [number, number] = [pickup.lat - 0.0062, pickup.lng - 0.0068]
  const approachDistanceMeters = Math.round(
    haversineMeters({ lat: approachStart[0], lng: approachStart[1] }, pickup) * 1.25,
  )

  let driverCoords: google.maps.LatLngLiteral | null = null
  let driverHeading = 0

  if (tripStatus === 'accepted') {
    const lat = approachStart[0] + (pickup.lat - approachStart[0]) * effectiveProgress
    const lng = approachStart[1] + (pickup.lng - approachStart[1]) * effectiveProgress
    driverCoords = { lat, lng }
    driverHeading = computeHeadingDeg(approachStart, [pickup.lat, pickup.lng])
  } else if (tripStatus === 'driver_arrived') {
    driverCoords = { lat: pickup.lat + 0.00025, lng: pickup.lng + 0.00025 }
    driverHeading = computeHeadingDeg(approachStart, [pickup.lat, pickup.lng])
  } else if (tripStatus === 'in_progress' && dropoff && routePath.length >= 2) {
    const split = splitPathAtProgress(routePath, effectiveProgress)
    if (split) {
      driverCoords = { lat: split.point[0], lng: split.point[1] }
      driverHeading = split.headingDeg
    }
  }

  function handleMapClick(ev: MapMouseEvent) {
    if (!interactive || !onPickPlace || !ev.detail.latLng) return
    const coords = {
      lat: Number(ev.detail.latLng.lat.toFixed(5)),
      lng: Number(ev.detail.latLng.lng.toFixed(5)),
    }
    const targetRole = pickMode
    onPickPlace({
      ...coords,
      address: nearestDhakaArea(coords, language),
    })
    void reverseGeocodeDhaka(coords, language).then((address) => {
      onRefinePlace?.(targetRole, { ...coords, address })
    })
  }

  function handleDragEnd(target: 'pickup' | 'dropoff', ev: google.maps.MapMouseEvent) {
    if (!interactive || !onRefinePlace || !ev.latLng) return
    const coords = {
      lat: Number(ev.latLng.lat().toFixed(5)),
      lng: Number(ev.latLng.lng().toFixed(5)),
    }
    onRefinePlace(target, {
      ...coords,
      address: nearestDhakaArea(coords, language),
    })
    void reverseGeocodeDhaka(coords, language).then((address) => {
      onRefinePlace(target, { ...coords, address })
    })
  }

  const routeDistance = dropoff
    ? (activeRoute?.distanceMeters ?? Math.max(800, Math.round(haversineMeters(pickup, dropoff))))
    : 0
  const routeDuration = dropoff ? (activeRoute?.durationSeconds ?? 0) : 0
  const routeFare = dropoff ? estimateFareBreakdown(vehicleType, routeDistance).total : 0

  const traveledMeters = Math.round(routeDistance * effectiveProgress)
  const remainingMeters = Math.max(0, routeDistance - traveledMeters)
  const remainingSeconds = Math.round(routeDuration * (1 - effectiveProgress))
  const progressPct = Math.min(100, Math.max(0, Math.round(effectiveProgress * 100)))
  const approachRemaining = Math.max(
    50,
    Math.round(approachDistanceMeters * (1 - effectiveProgress)),
  )
  const isTrackingTrip =
    tripStatus === 'accepted' || tripStatus === 'in_progress' || tripStatus === 'completed'

  return (
    <div className="relative isolate flex h-full min-h-[420px] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-xs">
      <div className="z-10 flex items-center justify-between gap-2 border-b border-slate-200/90 bg-white/95 px-3 py-2 backdrop-blur-sm sm:px-4 sm:py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm whitespace-nowrap">
            {t('map.title')}
          </span>
          {dropoff && isComputingRoute && (
            <span className="hidden text-xs text-slate-500 sm:inline whitespace-nowrap">
              · {t('map.roadLoading')}
            </span>
          )}
          {dropoff && !isComputingRoute && (
            <span className="hidden text-xs text-slate-500 sm:inline whitespace-nowrap">
              ·{' '}
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {formatRiderKm(routeDistance, language)}
              </span>
              {routeDuration > 0 && (
                <>
                  {' '}
                  ·{' '}
                  <span className="font-medium text-slate-700">
                    {formatRoadDuration(routeDuration, language)}
                  </span>
                </>
              )}{' '}
              ·{' '}
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                {formatRiderTaka(routeFare, language)}
              </span>
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {interactive && onChangePickMode && (
            <div className="flex shrink-0 items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 sm:gap-1 sm:p-1">
              <button
                type="button"
                onClick={() => onChangePickMode('pickup')}
                className={`min-h-[34px] rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors sm:px-3 sm:text-xs ${
                  pickMode === 'pickup'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="sm:hidden">{t('map.pickModePickupShort')}</span>
                <span className="hidden sm:inline">{t('map.pickModePickup')}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangePickMode('dropoff')}
                className={`min-h-[34px] rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors sm:px-3 sm:text-xs ${
                  pickMode === 'dropoff'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="sm:hidden">{t('map.pickModeDropoffShort')}</span>
                <span className="hidden sm:inline">{t('map.pickModeDropoff')}</span>
              </button>
            </div>
          )}
          {(tripStatus === 'in_progress' || tripStatus === 'accepted') && (
            <button
              type="button"
              onClick={() => setFollowVehicle((v) => !v)}
              className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors sm:text-xs ${
                followVehicle
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {followVehicle ? t('map.overviewRoute') : t('map.followVehicle')}
            </button>
          )}
        </div>
      </div>

      <div className="relative flex-1 min-h-[380px] lg:min-h-[540px]">
        <APIProvider
          key={language}
          apiKey={apiKey}
          libraries={['marker', 'routes']}
          language={language}
          region="BD"
          onError={() => onFallback?.()}
        >
          <GoogleMap
            className="absolute inset-0 h-full w-full"
            mapId={mapId}
            defaultCenter={{ lat: pickup.lat, lng: pickup.lng }}
            defaultZoom={14}
            gestureHandling="greedy"
            disableDefaultUI
            mapTypeId={mapTypeId}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={handleMapClick}
            onDragstart={() => setFollowVehicle(false)}
          >
            <MapCapabilityWatcher
              onCapabilityChange={setAdvancedMarkersReady}
              onFallback={onFallback}
            />

            <RouteLayer
              pickup={pickup}
              dropoff={dropoff}
              tripStatus={tripStatus}
              vehicleType={vehicleType}
              onRouteResolved={setRouteState}
            />

            <ProgressPolylineLayer
              pickup={pickup}
              pathCoords={routePath}
              tripStatus={tripStatus}
              effectiveProgress={effectiveProgress}
              followVehicle={followVehicle}
              driverCoords={driverCoords}
            />

            <MapControlButtons
              pickup={pickup}
              dropoff={dropoff}
              interactive={interactive}
              onFitRoute={() => setFollowVehicle(false)}
              onLocatePickup={(place) => onRefinePlace?.('pickup', place)}
            />

            {advancedMarkersReady &&
              interactive &&
              DHAKA_MAP_SPOTS.map((spot) => {
                const isSelected =
                  spot.address === pickup.address || dropoff?.address === spot.address
                return (
                  <AdvancedMarker
                    key={spot.id}
                    position={{ lat: spot.lat, lng: spot.lng }}
                    title={language === 'bn' ? spot.shortLabelBn : spot.shortLabelEn}
                    onClick={() =>
                      onPickPlace?.({
                        address: spot.address,
                        lat: spot.lat,
                        lng: spot.lng,
                      })
                    }
                  >
                    <div
                      className={`h-3.5 w-3.5 rounded-full border-2 border-white shadow-sm transition-transform hover:scale-125 ${
                        isSelected ? 'bg-emerald-600' : 'bg-slate-600'
                      }`}
                    />
                  </AdvancedMarker>
                )
              })}

            {advancedMarkersReady && (
              <AdvancedMarker
                position={{ lat: pickup.lat, lng: pickup.lng }}
                draggable={interactive}
                title={`${t('trip.pickupLabel')}: ${pickup.address}`}
                onDragEnd={(ev) => handleDragEnd('pickup', ev)}
              >
                <div className="relative flex h-7 w-7 items-center justify-center">
                  <span className="absolute h-7 w-7 animate-ping rounded-full bg-emerald-500/25" />
                  <span className="relative h-4 w-4 rounded-full border-[3px] border-white bg-emerald-600 shadow-md" />
                </div>
              </AdvancedMarker>
            )}

            {advancedMarkersReady && dropoff && (
              <AdvancedMarker
                position={{ lat: dropoff.lat, lng: dropoff.lng }}
                draggable={interactive}
                title={`${t('trip.dropoffLabel')}: ${dropoff.address}`}
                onDragEnd={(ev) => handleDragEnd('dropoff', ev)}
              >
                <div className="flex flex-col items-center">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full border-[3px] border-white bg-slate-900 shadow-md">
                    <span className="h-2 w-2 rounded-sm bg-white" />
                  </span>
                  <span className="-mt-1 h-2.5 w-0.5 rounded-b bg-slate-900" />
                </div>
              </AdvancedMarker>
            )}

            {advancedMarkersReady && driverCoords && (
              <AdvancedMarker position={driverCoords} title={t('trip.driver')}>
                <div className="relative flex h-10 w-10 items-center justify-center">
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-full border-[3px] border-white bg-emerald-700 text-white shadow-lg ring-4 ring-emerald-500/25 transition-transform duration-150"
                    style={{ transform: `rotate(${Math.round(driverHeading)}deg)` }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M12 2L4.5 20.3l.7.7L12 18l6.8 3 .7-.7L12 2z" />
                    </svg>
                  </span>
                  <span className="absolute -bottom-1 rounded bg-slate-900 px-1 text-[9px] font-bold leading-tight text-white shadow-xs">
                    {vehicleType === 'bike' ? 'B' : vehicleType === 'cng' ? 'C' : 'A'}
                  </span>
                </div>
              </AdvancedMarker>
            )}
          </GoogleMap>
        </APIProvider>

        {/* Map style switcher */}
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-xs backdrop-blur-sm">
          <button
            type="button"
            onClick={() => setMapTypeId('roadmap')}
            className={`min-h-[30px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              mapTypeId === 'roadmap'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {t('map.style.street')}
          </button>
          <button
            type="button"
            onClick={() => setMapTypeId('hybrid')}
            className={`min-h-[30px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              mapTypeId === 'hybrid'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {t('map.style.satellite')}
          </button>
        </div>

        {/* Turn-by-turn road directions drawer + live road progress bar */}
        <div className="pointer-events-none absolute right-3 bottom-3 left-3 z-10 space-y-2">
          {activeRoute?.error && (
            <div className="pointer-events-auto rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow-xs">
              {activeRoute.error}
            </div>
          )}

          {showDirections && activeRoute && activeRoute.steps.length > 0 && (
            <div className="pointer-events-auto max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-md backdrop-blur-sm">
              <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5">
                <span className="font-semibold text-slate-900">{t('map.directionsToggle')}</span>
                <button
                  type="button"
                  onClick={() => setShowDirections(false)}
                  className="rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  ✕
                </button>
              </div>
              <ol className="space-y-1.5">
                {activeRoute.steps.map((step, idx) => (
                  <li
                    key={`${idx}-${step.instruction}`}
                    className="flex items-start justify-between gap-3 text-slate-700"
                  >
                    <span>
                      <span className="mr-1.5 font-mono text-[11px] font-semibold text-emerald-700">
                        {idx + 1}.
                      </span>
                      {step.instruction}
                    </span>
                    {step.distanceMeters > 0 && (
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500">
                        {step.distanceMeters >= 1000
                          ? formatRiderKm(step.distanceMeters, language)
                          : `${step.distanceMeters}m`}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="pointer-events-auto space-y-2 rounded-xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 text-xs text-slate-600 shadow-xs backdrop-blur-sm">
            {isTrackingTrip && dropoff && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold tabular-nums text-emerald-700">
                    {tripStatus === 'in_progress' &&
                      `${t('trip.traveled', { dist: formatRiderKm(traveledMeters, language) })} · ${t('trip.remaining', { dist: formatRiderKm(remainingMeters, language) })}`}
                    {tripStatus === 'accepted' &&
                      t('trip.approachingPickup', {
                        dist: formatRiderKm(approachRemaining, language),
                      })}
                    {tripStatus === 'completed' &&
                      t('trip.completedSummary', {
                        dist: formatRiderKm(routeDistance, language),
                      })}
                  </span>
                  <div className="flex items-center gap-2">
                    {tripStatus === 'in_progress' && routeDuration > 0 && (
                      <span className="font-medium text-slate-700">
                        {t('trip.etaLeft', {
                          eta: formatRoadDuration(Math.max(60, remainingSeconds), language),
                        })}
                      </span>
                    )}
                    {tripStatus === 'in_progress' && onToggleLiveGps && (
                      <button
                        type="button"
                        onClick={onToggleLiveGps}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          useLiveGps
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {useLiveGps ? t('trip.liveGpsOn') : t('trip.liveGpsOff')}
                      </button>
                    )}
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full w-full origin-left rounded-full bg-emerald-600 transition-transform duration-150"
                    style={{
                      transform: `scaleX(${
                        tripStatus === 'completed' ? 1 : progressPct / 100
                      })`,
                    }}
                  />
                </div>
                {gpsErrorKey && <p className="text-[11px] text-amber-700">{t(gpsErrorKey)}</p>}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="truncate">
                {interactive ? t('map.dragHint') : t(`vehicle.${vehicleType}`)}
              </span>
              <div className="flex items-center gap-2.5">
                {dropoff && activeRoute && activeRoute.steps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowDirections((v) => !v)}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    {t('map.directionsToggle')} {showDirections ? '▼' : '▲'}
                  </button>
                )}
                <span className="font-medium text-slate-900">
                  {pickup.address.split(',')[0]}
                  {dropoff ? ` → ${dropoff.address.split(',')[0]}` : ''}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
