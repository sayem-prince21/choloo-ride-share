import { useEffect, useRef, useState } from 'react'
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
  formatRoadDuration,
  interpolateAlongPath,
  reverseGeocodeDhaka,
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

interface DhakaMapProps {
  pickup: Place
  dropoff?: Place
  pickMode?: 'pickup' | 'dropoff'
  onChangePickMode?: (mode: 'pickup' | 'dropoff') => void
  onPickPlace?: (place: Place) => void
  onRefinePlace?: (target: 'pickup' | 'dropoff', place: Place) => void
  onRouteMetrics?: (metrics: RouteMetrics | null) => void
  tripStatus?: TripStatus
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

function createDriverIcon(vehicleType: VehicleType): L.DivIcon {
  const shortCode = vehicleType === 'bike' ? 'B' : vehicleType === 'cng' ? 'C' : 'A'
  return L.divIcon({
    className: 'bg-transparent border-0',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<div class="flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-white bg-emerald-700 text-[11px] font-bold text-white shadow-lg ring-4 ring-emerald-500/25">
      ${shortCode}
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
  const googleMapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim()
  if (googleMapsApiKey) {
    return <GoogleDhakaMap apiKey={googleMapsApiKey} {...props} />
  }
  return <LeafletDhakaMap {...props} />
}

function LeafletDhakaMap({
  pickup,
  dropoff,
  pickMode = 'dropoff',
  onChangePickMode,
  onPickPlace,
  onRefinePlace,
  tripStatus,
  vehicleType = 'bike',
  interactive = true,
}: DhakaMapProps) {
  const { language, t } = useRiderI18n()
  const [mapStyle, setMapStyle] = useState<MapStyle>('street')
  const [showDirections, setShowDirections] = useState(false)
  const [driverProgress, setDriverProgress] = useState(0.15)
  const [locatingGps, setLocatingGps] = useState(false)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const landmarksLayerRef = useRef<L.LayerGroup | null>(null)
  const driverLayerRef = useRef<L.LayerGroup | null>(null)

  const interactiveRef = useRef(interactive)
  const pickModeRef = useRef(pickMode)
  const languageRef = useRef(language)
  const onPickPlaceRef = useRef(onPickPlace)
  const onRefinePlaceRef = useRef(onRefinePlace)

  useEffect(() => {
    interactiveRef.current = interactive
    pickModeRef.current = pickMode
    languageRef.current = language
    onPickPlaceRef.current = onPickPlace
    onRefinePlaceRef.current = onRefinePlace
  }, [interactive, pickMode, language, onPickPlace, onRefinePlace])

  const roadQuery = useRoadRoute(pickup, dropoff, language)
  const roadRoute = roadQuery.data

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

  // Render real OSRM road route polyline & fit bounds
  useEffect(() => {
    const map = mapRef.current
    const group = routeLayerRef.current
    if (!map || !group) return
    group.clearLayers()

    if (!dropoff) {
      map.setView([pickup.lat, pickup.lng], 14, { animate: true })
      return
    }

    const latlngs: [number, number][] =
      roadRoute && roadRoute.coordinates.length >= 2
        ? roadRoute.coordinates
        : [
            [pickup.lat, pickup.lng],
            [dropoff.lat, dropoff.lng],
          ]

    // Soft halo outline + crisp road route polyline
    L.polyline(latlngs, {
      color: '#059669',
      weight: 10,
      opacity: 0.22,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(group)

    const line = L.polyline(latlngs, {
      color: '#059669',
      weight: 5,
      opacity: 0.95,
      lineCap: 'round',
      lineJoin: 'round',
      dashArray: tripStatus === 'requested' || roadRoute?.isEstimated ? '9 8' : undefined,
    }).addTo(group)

    const bounds = line.getBounds()
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [54, 54], maxZoom: 16, animate: true })
    }
  }, [pickup.lat, pickup.lng, dropoff, roadRoute, tripStatus])

  // Animate driver progress during active trips
  useEffect(() => {
    if (tripStatus !== 'accepted' && tripStatus !== 'in_progress') {
      return
    }
    const id = window.setInterval(() => {
      setDriverProgress((prev) => {
        const next = prev + 0.055
        return next > 0.95 ? 0.1 : next
      })
    }, 550)
    return () => window.clearInterval(id)
  }, [tripStatus])

  // Render live moving driver marker along the actual road route
  useEffect(() => {
    const group = driverLayerRef.current
    if (!group) return
    group.clearLayers()

    let driverLatLng: [number, number] | null = null
    if (tripStatus === 'accepted') {
      const startLat = pickup.lat - 0.0065
      const startLng = pickup.lng - 0.0075
      driverLatLng = [
        startLat + (pickup.lat - startLat) * driverProgress,
        startLng + (pickup.lng - startLng) * driverProgress,
      ]
    } else if (tripStatus === 'driver_arrived') {
      driverLatLng = [pickup.lat + 0.0004, pickup.lng + 0.0005]
    } else if (tripStatus === 'in_progress' && dropoff) {
      const pathCoords: [number, number][] =
        roadRoute && roadRoute.coordinates.length >= 2
          ? roadRoute.coordinates
          : [
              [pickup.lat, pickup.lng],
              [dropoff.lat, dropoff.lng],
            ]
      driverLatLng = interpolateAlongPath(pathCoords, driverProgress)
    }

    if (driverLatLng) {
      L.marker(driverLatLng, {
        icon: createDriverIcon(vehicleType),
        zIndexOffset: 450,
      }).addTo(group)
    }
  }, [tripStatus, driverProgress, pickup.lat, pickup.lng, dropoff, roadRoute, vehicleType])

  function handleFitRoute() {
    const map = mapRef.current
    if (!map) return
    if (dropoff && roadRoute && roadRoute.coordinates.length >= 2) {
      const bounds = L.latLngBounds(roadRoute.coordinates)
      map.fitBounds(bounds, { padding: [54, 54], maxZoom: 16, animate: true })
    } else if (dropoff) {
      const bounds = L.latLngBounds([
        [pickup.lat, pickup.lng],
        [dropoff.lat, dropoff.lng],
      ])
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

  return (
    <div className="relative isolate flex h-full min-h-[420px] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-xs">
      <div className="z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/90 bg-white/95 px-4 py-2.5 backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-sm font-semibold text-slate-900">{t('map.title')}</span>
          {dropoff && roadQuery.isFetching && (
            <span className="text-xs text-slate-500">· {t('map.roadLoading')}</span>
          )}
          {dropoff && !roadQuery.isFetching && (
            <span className="text-xs text-slate-500">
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

        <div className="flex items-center gap-2">
          {interactive && onChangePickMode && (
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => onChangePickMode('pickup')}
                className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  pickMode === 'pickup'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('map.pickModePickup')}
              </button>
              <button
                type="button"
                onClick={() => onChangePickMode('dropoff')}
                className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  pickMode === 'dropoff'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('map.pickModeDropoff')}
              </button>
            </div>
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

        {/* Turn-by-turn road directions drawer + bottom route bar */}
        <div className="pointer-events-none absolute right-3 bottom-3 left-3 z-[400] space-y-2">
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

          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 text-xs text-slate-600 shadow-xs backdrop-blur-sm">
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
  )
}
