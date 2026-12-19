import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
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
  useRoadRoute,
} from './routing'
import { GoogleDhakaMap } from './GoogleDhakaMap'
import type { RouteMetrics } from './GoogleDhakaMap'

type MapStyle = 'street' | 'osm' | 'satellite'

const TILE_LAYERS: Record<MapStyle, { url: string; attribution: string; maxZoom: number }> = {
  street: {
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19,
  },
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 18,
  },
}

export interface DhakaMapProps {
  pickup: Place
  dropoff?: Place
  pickMode?: 'pickup' | 'dropoff'
  onChangePickMode?: (mode: 'pickup' | 'dropoff') => void
  onPickPlace?: (place: Place) => void
  onRefinePlace?: (target: 'pickup' | 'dropoff', place: Place) => void
  onRouteMetrics?: (metrics: RouteMetrics | null) => void
  onLiveProgressChange?: (progress: number) => void
  tripStatus?: TripStatus
  liveProgress?: number
  useLiveGps?: boolean
  gpsCoords?: [number, number] | null
  gpsErrorKey?: string | null
  onToggleLiveGps?: () => void
  vehicleType?: VehicleType
  interactive?: boolean
}

function createPinIcon(kind: 'pickup' | 'dropoff'): L.DivIcon {
  if (kind === 'pickup') {
    return L.divIcon({
      className: 'bg-transparent border-0',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div class="relative flex h-7 w-7 items-center justify-center">
        <span class="absolute h-7 w-7 rounded-full bg-emerald-500/25 animate-ping"></span>
        <span class="relative h-4 w-4 rounded-full border-[3px] border-white bg-emerald-600 shadow-md"></span>
      </div>`,
    })
  }
  return L.divIcon({
    className: 'bg-transparent border-0',
    iconSize: [28, 34],
    iconAnchor: [14, 30],
    html: `<div class="flex flex-col items-center">
      <span class="flex h-6 w-6 items-center justify-center rounded-full border-[3px] border-white bg-slate-900 shadow-md">
        <span class="h-2 w-2 rounded-sm bg-white"></span>
      </span>
      <span class="-mt-1 h-2.5 w-0.5 rounded-b bg-slate-900"></span>
    </div>`,
  })
}

function createDriverIcon(vehicleType: VehicleType, headingDeg: number): L.DivIcon {
  const shortCode = vehicleType === 'bike' ? 'B' : vehicleType === 'cng' ? 'C' : 'A'
  return L.divIcon({
    className: 'bg-transparent border-0',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    html: `<div class="relative flex h-10 w-10 items-center justify-center">
      <span
        class="flex h-9 w-9 items-center justify-center rounded-full border-[3px] border-white bg-emerald-700 text-white shadow-lg ring-4 ring-emerald-500/25 transition-transform duration-150"
        style="transform: rotate(${Math.round(headingDeg)}deg)"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2L4.5 20.3l.7.7L12 18l6.8 3 .7-.7L12 2z"/>
        </svg>
      </span>
      <span class="absolute -bottom-1 rounded bg-slate-900 px-1 text-[9px] font-bold leading-tight text-white shadow-xs">${shortCode}</span>
    </div>`,
  })
}

function createLandmarkIcon(active: boolean): L.DivIcon {
  return L.divIcon({
    className: 'bg-transparent border-0',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<div class="h-3.5 w-3.5 rounded-full border-2 border-white shadow-sm transition-transform hover:scale-125 ${
      active ? 'bg-emerald-600' : 'bg-slate-500'
    }"></div>`,
  })
}

export function DhakaMap(props: DhakaMapProps) {
  const [googleFallback, setGoogleFallback] = useState(false)
  const googleMapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim()
  const googleMapsMapId = (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID ?? '').trim() || 'DEMO_MAP_ID'

  if (googleMapsApiKey && !googleFallback) {
    return (
      <GoogleDhakaMap
        apiKey={googleMapsApiKey}
        mapId={googleMapsMapId}
        onFallback={() => setGoogleFallback(true)}
        {...props}
      />
    )
  }
  return <LeafletDhakaMap fallbackNotice={googleFallback} {...props} />
}

function LeafletDhakaMap({
  pickup,
  dropoff,
  pickMode = 'dropoff',
  onChangePickMode,
  onPickPlace,
  onRefinePlace,
  onRouteMetrics,
  onLiveProgressChange,
  fallbackNotice = false,
  tripStatus,
  liveProgress = 0,
  useLiveGps = false,
  gpsCoords = null,
  gpsErrorKey = null,
  onToggleLiveGps,
  vehicleType = 'bike',
  interactive = true,
}: DhakaMapProps & { fallbackNotice?: boolean }) {
  const { language, t } = useRiderI18n()
  const [mapStyle, setMapStyle] = useState<MapStyle>('street')
  const [showDirections, setShowDirections] = useState(false)
  const [followVehicle, setFollowVehicle] = useState(true)
  const [locatingGps, setLocatingGps] = useState(false)
  const [noticeDismissed, setNoticeDismissed] = useState(false)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const landmarksLayerRef = useRef<L.LayerGroup | null>(null)
  const driverLayerRef = useRef<L.LayerGroup | null>(null)
  const lastFittedKeyRef = useRef<string>('')

  const interactiveRef = useRef(interactive)
  const pickModeRef = useRef(pickMode)
  const languageRef = useRef(language)
  const onPickPlaceRef = useRef(onPickPlace)
  const onRefinePlaceRef = useRef(onRefinePlace)
  const onRouteMetricsRef = useRef(onRouteMetrics)
  const onLiveProgressChangeRef = useRef(onLiveProgressChange)

  useEffect(() => {
    interactiveRef.current = interactive
    pickModeRef.current = pickMode
    languageRef.current = language
    onPickPlaceRef.current = onPickPlace
    onRefinePlaceRef.current = onRefinePlace
    onRouteMetricsRef.current = onRouteMetrics
    onLiveProgressChangeRef.current = onLiveProgressChange
  }, [
    interactive,
    pickMode,
    language,
    onPickPlace,
    onRefinePlace,
    onRouteMetrics,
    onLiveProgressChange,
  ])

  const roadQuery = useRoadRoute(pickup, dropoff, language)
  const roadRoute = roadQuery.data

  const routePath = useMemo<[number, number][]>(() => {
    if (!dropoff) return []
    if (roadRoute && roadRoute.coordinates.length >= 2) return roadRoute.coordinates
    return [
      [pickup.lat, pickup.lng],
      [dropoff.lat, dropoff.lng],
    ]
  }, [pickup.lat, pickup.lng, dropoff, roadRoute])

  const effectiveProgress =
    tripStatus === 'in_progress' && useLiveGps && gpsCoords && routePath.length >= 2
      ? snapPointToPath(routePath, gpsCoords)
      : liveProgress

  const approachStart = useMemo<[number, number]>(
    () => [pickup.lat - 0.0062, pickup.lng - 0.0068],
    [pickup.lat, pickup.lng],
  )
  const approachDistanceMeters = Math.round(
    haversineMeters({ lat: approachStart[0], lng: approachStart[1] }, pickup) * 1.25,
  )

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
    if (roadRoute) {
      onRouteMetricsRef.current?.({
        distanceMeters: roadRoute.distanceMeters,
        durationSeconds: roadRoute.durationSeconds,
      })
    }
  }, [dropoff, roadRoute])

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const map = L.map(el, {
      center: [pickup.lat, pickup.lng],
      zoom: 14,
      zoomControl: false,
      attributionControl: true,
    })

    const routeGroup = L.layerGroup().addTo(map)
    const landmarksGroup = L.layerGroup().addTo(map)
    const markersGroup = L.layerGroup().addTo(map)
    const driverGroup = L.layerGroup().addTo(map)

    mapRef.current = map
    routeLayerRef.current = routeGroup
    landmarksLayerRef.current = landmarksGroup
    markersLayerRef.current = markersGroup
    driverLayerRef.current = driverGroup

    map.on('dragstart', () => {
      setFollowVehicle(false)
    })

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!interactiveRef.current || !onPickPlaceRef.current) return
      const coords = {
        lat: Number(e.latlng.lat.toFixed(5)),
        lng: Number(e.latlng.lng.toFixed(5)),
      }
      const targetRole = pickModeRef.current
      const lang = languageRef.current
      const immediatePlace: Place = {
        ...coords,
        address: nearestDhakaArea(coords, lang),
      }
      onPickPlaceRef.current(immediatePlace)

      void reverseGeocodeDhaka(coords, lang).then((resolvedAddress) => {
        onRefinePlaceRef.current?.(targetRole, {
          ...coords,
          address: resolvedAddress,
        })
      })
    })

    const observer = new ResizeObserver(() => {
      map.invalidateSize()
    })
    observer.observe(el)

    return () => {
      observer.disconnect()
      map.remove()
      mapRef.current = null
      tileLayerRef.current = null
      routeLayerRef.current = null
      landmarksLayerRef.current = null
      markersLayerRef.current = null
      driverLayerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Switch tile layer when mapStyle changes
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current)
    }
    const cfg = TILE_LAYERS[mapStyle]
    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map)
    tileLayerRef.current = layer
  }, [mapStyle])

  // Render clickable Dhaka landmark dots when interactive
  useEffect(() => {
    const group = landmarksLayerRef.current
    if (!group) return
    group.clearLayers()
    if (!interactive) return

    for (const spot of DHAKA_MAP_SPOTS) {
      const isSelected = spot.address === pickup.address || dropoff?.address === spot.address
      const marker = L.marker([spot.lat, spot.lng], {
        icon: createLandmarkIcon(isSelected),
        zIndexOffset: 50,
      })
      const label = language === 'bn' ? spot.shortLabelBn : spot.shortLabelEn
      marker.bindTooltip(label, {
        direction: 'top',
        offset: [0, -6],
        className: 'text-xs font-medium',
      })
      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev)
        onPickPlaceRef.current?.({
          address: spot.address,
          lat: spot.lat,
          lng: spot.lng,
        })
      })
      marker.addTo(group)
    }
  }, [interactive, language, pickup.address, dropoff?.address])

  // Render pickup & dropoff markers (draggable when interactive)
  useEffect(() => {
    const group = markersLayerRef.current
    if (!group) return
    group.clearLayers()

    const pickupMarker = L.marker([pickup.lat, pickup.lng], {
      icon: createPinIcon('pickup'),
      draggable: interactive,
      zIndexOffset: 300,
    })
    pickupMarker.bindTooltip(`${t('trip.pickupLabel')}: ${pickup.address.split(',')[0]}`, {
      direction: 'top',
      offset: [0, -14],
    })
    pickupMarker.on('dragend', () => {
      const pos = pickupMarker.getLatLng()
      const coords = { lat: Number(pos.lat.toFixed(5)), lng: Number(pos.lng.toFixed(5)) }
      const lang = languageRef.current
      onRefinePlaceRef.current?.('pickup', {
        ...coords,
        address: nearestDhakaArea(coords, lang),
      })
      void reverseGeocodeDhaka(coords, lang).then((address) => {
        onRefinePlaceRef.current?.('pickup', { ...coords, address })
      })
    })
    pickupMarker.addTo(group)

    if (dropoff) {
      const dropoffMarker = L.marker([dropoff.lat, dropoff.lng], {
        icon: createPinIcon('dropoff'),
        draggable: interactive,
        zIndexOffset: 320,
      })
      dropoffMarker.bindTooltip(`${t('trip.dropoffLabel')}: ${dropoff.address.split(',')[0]}`, {
        direction: 'top',
        offset: [0, -26],
      })
      dropoffMarker.on('dragend', () => {
        const pos = dropoffMarker.getLatLng()
        const coords = { lat: Number(pos.lat.toFixed(5)), lng: Number(pos.lng.toFixed(5)) }
        const lang = languageRef.current
        onRefinePlaceRef.current?.('dropoff', {
          ...coords,
          address: nearestDhakaArea(coords, lang),
        })
        void reverseGeocodeDhaka(coords, lang).then((address) => {
          onRefinePlaceRef.current?.('dropoff', { ...coords, address })
        })
      })
      dropoffMarker.addTo(group)
    }
  }, [pickup, dropoff, interactive, t])

  // Fit map bounds only when route endpoints or geometry change (never on every progress tick)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (!dropoff) {
      const key = `single:${pickup.lat.toFixed(4)},${pickup.lng.toFixed(4)}`
      if (lastFittedKeyRef.current !== key) {
        lastFittedKeyRef.current = key
        map.setView([pickup.lat, pickup.lng], 14, { animate: true })
      }
      return
    }

    const fitKey = `${pickup.lat.toFixed(4)},${pickup.lng.toFixed(4)}->${dropoff.lat.toFixed(4)},${dropoff.lng.toFixed(4)}:${routePath.length}`
    if (lastFittedKeyRef.current === fitKey) return
    lastFittedKeyRef.current = fitKey

    const bounds = L.latLngBounds(routePath)
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [54, 54], maxZoom: 16, animate: true })
    }
  }, [pickup.lat, pickup.lng, dropoff, routePath])

  // Render traveled road (solid emerald) vs remaining road (muted slate dashed) + live moving vehicle
  useEffect(() => {
    const map = mapRef.current
    const routeGroup = routeLayerRef.current
    const driverGroup = driverLayerRef.current
    if (!map || !routeGroup || !driverGroup) return

    routeGroup.clearLayers()
    driverGroup.clearLayers()

    if (!dropoff || routePath.length < 2) return

    let driverLatLng: [number, number] | null = null
    let driverHeading = 0

    if (tripStatus === 'in_progress') {
      const split = splitPathAtProgress(routePath, effectiveProgress)
      if (split) {
        // Remaining road ahead (muted dashed slate line)
        if (split.remaining.length >= 2) {
          L.polyline(split.remaining, {
            color: '#64748b',
            weight: 5,
            opacity: 0.65,
            dashArray: '8 8',
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(routeGroup)
        }
        // Traveled road covered so far (crisp solid emerald + glow halo)
        if (split.traveled.length >= 2) {
          L.polyline(split.traveled, {
            color: '#059669',
            weight: 11,
            opacity: 0.24,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(routeGroup)
          L.polyline(split.traveled, {
            color: '#059669',
            weight: 6,
            opacity: 1,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(routeGroup)
        }
        driverLatLng = split.point
        driverHeading = split.headingDeg
      }
    } else if (tripStatus === 'completed') {
      // 100% traveled route
      L.polyline(routePath, {
        color: '#059669',
        weight: 11,
        opacity: 0.24,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(routeGroup)
      L.polyline(routePath, {
        color: '#059669',
        weight: 6,
        opacity: 1,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(routeGroup)
    } else {
      // Pre-trip / requested / accepted / driver_arrived full route preview
      L.polyline(routePath, {
        color: '#059669',
        weight: 10,
        opacity: 0.18,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(routeGroup)
      L.polyline(routePath, {
        color: tripStatus === 'accepted' || tripStatus === 'driver_arrived' ? '#64748b' : '#059669',
        weight: 5,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
        dashArray: tripStatus === 'requested' || roadRoute?.isEstimated ? '9 8' : undefined,
      }).addTo(routeGroup)

      if (tripStatus === 'accepted') {
        const approachPoint: [number, number] = [
          approachStart[0] + (pickup.lat - approachStart[0]) * effectiveProgress,
          approachStart[1] + (pickup.lng - approachStart[1]) * effectiveProgress,
        ]
        // Approach road traveled by driver (emerald) + remaining to pickup (dashed)
        L.polyline([approachStart, approachPoint], {
          color: '#059669',
          weight: 4,
          opacity: 0.85,
          lineCap: 'round',
        }).addTo(routeGroup)
        L.polyline([approachPoint, [pickup.lat, pickup.lng]], {
          color: '#0f766e',
          weight: 4,
          opacity: 0.75,
          dashArray: '6 6',
          lineCap: 'round',
        }).addTo(routeGroup)
        driverLatLng = approachPoint
        driverHeading = computeHeadingDeg(approachStart, [pickup.lat, pickup.lng])
      } else if (tripStatus === 'driver_arrived') {
        driverLatLng = [pickup.lat + 0.00025, pickup.lng + 0.00025]
        driverHeading = computeHeadingDeg(approachStart, [pickup.lat, pickup.lng])
      }
    }

    if (driverLatLng) {
      L.marker(driverLatLng, {
        icon: createDriverIcon(vehicleType, driverHeading),
        zIndexOffset: 450,
      }).addTo(driverGroup)

      if (followVehicle && (tripStatus === 'in_progress' || tripStatus === 'accepted')) {
        map.panTo(driverLatLng, { animate: true, duration: 0.35 })
      }
    }
  }, [
    dropoff,
    routePath,
    roadRoute?.isEstimated,
    tripStatus,
    effectiveProgress,
    pickup.lat,
    pickup.lng,
    vehicleType,
    followVehicle,
    approachStart,
  ])

  function handleFitRoute() {
    const map = mapRef.current
    if (!map) return
    setFollowVehicle(false)
    if (dropoff && routePath.length >= 2) {
      const bounds = L.latLngBounds(routePath)
      map.fitBounds(bounds, { padding: [54, 54], maxZoom: 16, animate: true })
    } else {
      map.setView([pickup.lat, pickup.lng], 14, { animate: true })
    }
  }

  function handleLocateUser() {
    if (!navigator.geolocation) return
    setLocatingGps(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false)
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        }
        mapRef.current?.setView([coords.lat, coords.lng], 15, { animate: true })
        if (interactive && onRefinePlace) {
          onRefinePlace('pickup', { ...coords, address: nearestDhakaArea(coords, language) })
          void reverseGeocodeDhaka(coords, language).then((address) => {
            onRefinePlace('pickup', { ...coords, address })
          })
        }
      },
      () => {
        setLocatingGps(false)
        mapRef.current?.setView([pickup.lat, pickup.lng], 15, { animate: true })
      },
      { enableHighAccuracy: true, timeout: 5000 },
    )
  }

  const routeDistance = dropoff
    ? (roadRoute?.distanceMeters ?? Math.max(800, Math.round(haversineMeters(pickup, dropoff))))
    : 0
  const routeDuration = dropoff ? (roadRoute?.durationSeconds ?? 0) : 0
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
          {dropoff && roadQuery.isFetching && (
            <span className="hidden text-xs text-slate-500 sm:inline whitespace-nowrap">
              · {t('map.roadLoading')}
            </span>
          )}
          {dropoff && !roadQuery.isFetching && (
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
        <div ref={containerRef} className="absolute inset-0 h-full w-full" />

        {/* Map style switcher */}
        <div className="absolute top-3 left-3 z-[400] flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-xs backdrop-blur-sm">
          {(['street', 'osm', 'satellite'] as const).map((style) => (
            <button
              key={style}
              type="button"
              onClick={() => setMapStyle(style)}
              className={`min-h-[30px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                mapStyle === style
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {t(`map.style.${style}`)}
            </button>
          ))}
        </div>

        {/* Zoom & GPS controls */}
        <div className="absolute top-3 right-3 z-[400] flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-xs backdrop-blur-sm">
          <button
            type="button"
            aria-label={t('map.zoomIn')}
            onClick={() => mapRef.current?.zoomIn()}
            className="flex h-9 w-9 items-center justify-center border-b border-slate-200 text-base font-semibold text-slate-700 hover:bg-slate-50"
          >
            +
          </button>
          <button
            type="button"
            aria-label={t('map.zoomOut')}
            onClick={() => mapRef.current?.zoomOut()}
            className="flex h-9 w-9 items-center justify-center border-b border-slate-200 text-base font-semibold text-slate-700 hover:bg-slate-50"
          >
            −
          </button>
          <button
            type="button"
            aria-label={t('map.resetView')}
            title={t('map.resetView')}
            onClick={handleFitRoute}
            className="flex h-9 w-9 items-center justify-center border-b border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ⌖
          </button>
          <button
            type="button"
            aria-label={t('map.myLocation')}
            title={t('map.myLocation')}
            onClick={handleLocateUser}
            disabled={locatingGps}
            className="flex h-9 w-9 items-center justify-center text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
          >
            {locatingGps ? '…' : '◎'}
          </button>
        </div>

        {/* Turn-by-turn road directions drawer + live road progress bar */}
        <div className="pointer-events-none absolute right-3 bottom-3 left-3 z-[400] space-y-2">
          {fallbackNotice && !noticeDismissed && (
            <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/95 px-3 py-2 text-xs text-amber-900 shadow-xs backdrop-blur-sm">
              <span>{t('map.fallbackNotice')}</span>
              <button
                type="button"
                onClick={() => setNoticeDismissed(true)}
                className="shrink-0 rounded px-1.5 py-0.5 text-amber-700 hover:bg-amber-100"
              >
                ✕
              </button>
            </div>
          )}

          {showDirections && roadRoute && roadRoute.steps.length > 0 && (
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
                {roadRoute.steps.map((step, idx) => (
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
                {dropoff && roadRoute && roadRoute.steps.length > 0 && (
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
