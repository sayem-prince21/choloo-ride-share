import { NavLink, Outlet, useNavigate } from 'react-router'
import { useRiderI18n } from './i18n'
import { useRiderSession } from './session'

export function RiderLayout() {
  const { language, toggleLanguage, t } = useRiderI18n()
  const navigate = useNavigate()
  const session = useRiderSession((s) => s.session)
  const signOut = useRiderSession((s) => s.signOut)

  const navItems = [
    { to: '/', label: t('nav.ride'), end: true },
    { to: '/history', label: t('nav.history'), end: false },
    { to: '/places', label: t('nav.places'), end: false },
    { to: '/admin', label: t('nav.admin'), end: false },
  ]

  return (
    <div className="min-h-screen bg-slate-50 pb-20 md:pb-8">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3 sm:px-6">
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

          <div className="flex shrink-0 items-center">
            {session ? (
              <button
                type="button"
                onClick={() => {
                  signOut()
                  void navigate('/sign-in')
                }}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50"
              >
                {t('common.signOut')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void navigate('/sign-in')}
                className="min-h-[40px] rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-700"
              >
                {t('common.signIn')}
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 pt-4 sm:px-6">
        <p className="text-xs text-slate-500">
          {session ? session.user.phone : t('signIn.subtitle')}
        </p>
        <button
          type="button"
          onClick={toggleLanguage}
          className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:border-slate-300 hover:text-slate-900"
        >
          {language === 'bn' ? 'English' : 'বাংলা'}
        </button>
      </div>

      <main className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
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
              `flex min-h-[44px] items-center justify-center px-2 text-xs font-medium whitespace-nowrap ${
                isActive ? 'font-semibold text-emerald-700' : 'text-slate-600'
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
