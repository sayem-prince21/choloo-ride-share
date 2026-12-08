import { NavLink, Outlet } from 'react-router'
import { useSession } from '../features/auth/session'

const NAV_ITEMS = [
  { to: '/admin/trips', label: 'Trips' },
  { to: '/', label: 'Rider view' },
]

export function AppLayout() {
  const phone = useSession((state) => state.session?.user.phone)
  const signOut = useSession((state) => state.signOut)

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
          <span className="font-semibold text-emerald-700">Choloo Admin</span>
          <nav className="flex gap-4 text-sm">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  isActive ? 'font-medium text-slate-900' : 'text-slate-500 hover:text-slate-900'
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm text-slate-500">
            <span>{phone}</span>
            <button onClick={signOut} className="text-slate-700 hover:text-slate-900">
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
