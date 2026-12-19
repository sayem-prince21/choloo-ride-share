import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'
import type { Place, SavedPlace } from '@choloo/types'
import { placesApi } from './api'
import { useRiderI18n } from './i18n'
import { useRiderRouteStore } from './routeStore'
import { useRiderSession } from './session'

export function DestinationSearchBar() {
  const { t } = useRiderI18n()
  const navigate = useNavigate()
  const location = useLocation()
  const session = useRiderSession((s) => s.session)

  const pickup = useRiderRouteStore((s) => s.pickup)
  const destination = useRiderRouteStore((s) => s.destination)
  const searchText = useRiderRouteStore((s) => s.searchText)
  const setSearchText = useRiderRouteStore((s) => s.setSearchText)
  const setDestination = useRiderRouteStore((s) => s.setDestination)
  const selectDestination = useRiderRouteStore((s) => s.selectDestination)
  const clearDestination = useRiderRouteStore((s) => s.clearDestination)
  const setPickMode = useRiderRouteStore((s) => s.setPickMode)

  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [focused, setFocused] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const trimmed = searchText.trim()
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), 220)
    return () => window.clearTimeout(timer)
  }, [searchText])

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setFocused(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  const searchQuery = useQuery({
    queryKey: ['rider', 'place-search', debouncedQuery],
    queryFn: () => placesApi.search(debouncedQuery, pickup),
    enabled: focused && debouncedQuery.length >= 2 && debouncedQuery !== destination?.address,
  })

  const savedQuery = useQuery({
    queryKey: ['rider', 'saved-places', session?.user.id],
    queryFn: placesApi.listSaved,
    enabled: Boolean(session && focused),
  })

  const showSearchResults =
    focused && debouncedQuery.length >= 2 && debouncedQuery !== destination?.address
  const showSavedDropdown =
    focused && !showSearchResults && Boolean(savedQuery.data && savedQuery.data.length > 0)
  const dropdownOpen = showSearchResults || showSavedDropdown

  function handleSelect(place: Place) {
    selectDestination(place)
    setPickMode('dropoff')
    setFocused(false)
    if (location.pathname !== '/') {
      void navigate('/', { state: { destination: place } })
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative z-20 mx-auto max-w-7xl px-3 pt-2.5 sm:px-6 sm:pt-3"
    >
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-emerald-700"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </span>

        <input
          type="text"
          role="combobox"
          aria-expanded={dropdownOpen}
          aria-autocomplete="list"
          aria-label={t('search.topPlaceholder')}
          value={searchText}
          onFocus={() => {
            setFocused(true)
            setPickMode('dropoff')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setFocused(false)
          }}
          onChange={(e) => {
            const val = e.target.value
            setSearchText(val)
            setFocused(true)
            if (!val.trim()) setDestination(undefined)
          }}
          placeholder={t('search.topPlaceholder')}
          className={`min-h-[44px] w-full rounded-xl border bg-white py-2 pl-10 text-sm text-slate-900 shadow-xs outline-none transition-colors placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 ${
            searchText ? 'pr-10' : 'pr-4'
          } ${focused ? 'border-emerald-600' : 'border-slate-200 hover:border-slate-300'}`}
        />

        {searchText && (
          <button
            type="button"
            aria-label={t('search.clearLabel')}
            onClick={() => {
              clearDestination()
              setFocused(true)
            }}
            className="absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        )}
      </div>

      {dropdownOpen && (
        <div
          role="listbox"
          className="absolute right-3 left-3 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg divide-y divide-slate-100 sm:right-6 sm:left-6"
        >
          {showSearchResults && (
            <>
              {searchQuery.isPending && (
                <p className="px-4 py-3 text-sm text-slate-500">{t('common.wait')}</p>
              )}
              {searchQuery.data?.length === 0 && (
                <p className="px-4 py-3 text-sm text-slate-500">{t('search.empty')}</p>
              )}
              {searchQuery.data?.map((place) => (
                <button
                  key={`${place.lat}-${place.lng}-${place.address}`}
                  type="button"
                  role="option"
                  aria-selected={destination?.address === place.address}
                  onClick={() => handleSelect(place)}
                  className="flex min-h-[44px] w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-slate-800 transition-colors hover:bg-emerald-50/50"
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-slate-400"
                  />
                  <span className="truncate">{place.address}</span>
                </button>
              ))}
            </>
          )}

          {showSavedDropdown &&
            savedQuery.data?.map((saved) => (
              <button
                key={saved.id}
                type="button"
                role="option"
                aria-selected={destination?.address === saved.place.address}
                onClick={() => handleSelect(saved.place)}
                className="flex min-h-[44px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm text-slate-800 transition-colors hover:bg-emerald-50/50"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-emerald-600"
                  />
                  <span className="font-medium text-slate-900">{formatSavedLabel(saved, t)}</span>
                  <span className="truncate text-slate-500">
                    {saved.place.address}
                  </span>
                </span>
              </button>
            ))}
        </div>
      )}
    </div>
  )
}

function formatSavedLabel(saved: SavedPlace, t: (key: string) => string): string {
  if (saved.label === 'other') return saved.name ?? t('places.other')
  return t(`places.${saved.label}`)
}
