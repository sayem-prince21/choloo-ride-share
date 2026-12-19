import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { DestinationSearchBar } from './DestinationSearchBar'
import { useRiderI18n } from './i18n'
import { RiderAuthModal } from './RiderAuthModal'
import { useRiderSession } from './session'

export function RiderLayout() {
  const { toggleLanguage, t } = useRiderI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const session = useRiderSession((s) => s.session)

  const navItems = [
    { to: '/', label: t('nav.ride'), shortLabel: t('nav.ride'), end: true },
    { to: '/history', label: t('nav.history'), shortLabel: t('nav.historyShort'), end: false },
    { to: '/places', label: t('nav.places'), shortLabel: t('nav.placesShort'), end: false },
    { to: '/profile', label: t('nav.profile'), shortLabel: t('nav.profile'), end: false },
  ]

  const displayName = session?.user.name?.trim() || session?.user.phone || ''
  const initial = displayName ? displayName.slice(0, 1).toUpperCase() : '?'

  return (
    <div className="min-h-screen bg-slate-50 pb-20 md:pb-8">
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-3 px-3 sm:gap-6 sm:px-6">
          <NavLink
            to="/"
            className="text-lg font-bold tracking-tight text-emerald-700 whitespace-nowrap shrink-0"
          >
            {t('brand.name')}
          </NavLink>

          <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'font-semibold text-slate-900 underline decoration-emerald-600 decoration-2 underline-offset-8'
                      : 'text-slate-600 hover:text-slate-900'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {session ? (
              <button
                type="button"
                onClick={() => void navigate('/profile')}
                aria-label={t('nav.profile')}
                title={t('nav.profile')}
                className="flex min-h-[38px] max-w-[136px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:border-emerald-300 hover:bg-emerald-50/40 sm:max-w-[176px] sm:px-3"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-bold text-white">
                  {initial}
                </span>
                <span className="truncate">{displayName}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void navigate('/sign-in')}
                className="min-h-[38px] rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-700 sm:px-4"
              >
                {t('common.signIn')}
              </button>
            )}

            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={t('common.switchLangLabel')}
              title={t('common.switchLangLabel')}
              className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap transition-colors hover:border-emerald-300 hover:bg-emerald-50/60 hover:text-emerald-800 active:scale-[0.98]"
            >
              <GlobeIcon />
              <span>{t('common.langShort')}</span>
            </button>
          </div>
        </div>
      </header>

      {location.pathname !== '/sign-in' && <DestinationSearchBar />}

      <main className="mx-auto max-w-7xl px-3 py-2.5 sm:px-6 sm:py-4">
        <Outlet />
      </main>

      <nav
        aria-label="Mobile navigation"
        className="fixed right-0 bottom-0 left-0 z-40 grid h-16 grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium whitespace-nowrap ${
                isActive ? 'font-semibold text-emerald-700' : 'text-slate-600'
              }`
            }
          >
            <NavTabIcon path={item.to} />
            <span>{item.shortLabel}</span>
          </NavLink>
        ))}
      </nav>

      <RiderAuthModal />
    </div>
  )
}

function NavTabIcon({ path }: { path: string }) {
  if (path === '/') {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z" />
        <circle cx="12" cy="10" r="2.5" />
      </svg>
    )
  }
  if (path === '/history') {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    )
  }
  if (path === '/places') {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z" />
      </svg>
    )
  }
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20a8 8 0 0 1 16 0" />
    </svg>
  )
}

function GlobeIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="text-emerald-700"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a13.5 13.5 0 0 1 3.5 9 13.5 13.5 0 0 1-3.5 9 13.5 13.5 0 0 1-3.5-9A13.5 13.5 0 0 1 12 3Z" />
    </svg>
  )
}
