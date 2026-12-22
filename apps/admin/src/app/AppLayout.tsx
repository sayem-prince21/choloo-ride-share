import type { AdminPermission } from '@choloo/types'
import { Link, NavLink, Outlet } from 'react-router'
import { useSession } from '../features/auth/session'
import { useAdminSync, useCan } from '../features/auth/useAdmin'
import { useOpenSos } from '../features/safety/useOpenSos'
import { ADMIN_ROLE_LABELS } from '../shared/lib/admin-roles'

const NAV_ITEMS: { to: string; label: string; permission: AdminPermission }[] = [
  { to: '/trips', label: 'Trips', permission: 'trips.view' },
  { to: '/safety', label: 'Safety', permission: 'safety.respond' },
  { to: '/demand', label: 'Demand', permission: 'trips.view' },
  { to: '/tickets', label: 'Tickets', permission: 'tickets.handle' },
  { to: '/drivers', label: 'Drivers', permission: 'drivers.view' },
  { to: '/gps', label: 'GPS', permission: 'drivers.view' },
  { to: '/promos', label: 'Promos', permission: 'promos.manage' },
  { to: '/payouts', label: 'Payouts', permission: 'payouts.manage' },
  { to: '/quests', label: 'Quests', permission: 'quests.manage' },
  { to: '/team', label: 'Team', permission: 'team.manage' },
  { to: '/system', label: 'System', permission: 'system.manage' },
  { to: '/audit', label: 'Audit log', permission: 'audit.view' },
]

export function AppLayout() {
  useAdminSync()
  const user = useSession((state) => state.session?.user)
  const signOut = useSession((state) => state.signOut)
  const sos = useOpenSos()

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
          <span className="font-semibold text-emerald-700">Choloo Admin</span>
          <nav className="flex gap-4 text-sm">
            {NAV_ITEMS.map((item) => (
              <NavItem key={item.to} {...item} />
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm text-slate-500">
            <span>{user?.name ?? user?.phone}</span>
            {user?.adminRole && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                {ADMIN_ROLE_LABELS[user.adminRole]}
              </span>
            )}
            <button onClick={signOut} className="text-slate-700 hover:text-slate-900">
              Sign out
            </button>
          </div>
        </div>
      </header>
      {sos.count > 0 && (
        <Link
          to="/safety?status=open"
          role="alert"
          className="block bg-red-600 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-red-700"
        >
          {sos.count === 1 ? '1 open SOS alert' : `${sos.count} open SOS alerts`} — open the safety
          queue now
        </Link>
      )}
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}

function NavItem({
  to,
  label,
  permission,
}: {
  to: string
  label: string
  permission: AdminPermission
}) {
  if (!useCan(permission)) return null
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        isActive ? 'font-medium text-slate-900' : 'text-slate-500 hover:text-slate-900'
      }
    >
      {label}
    </NavLink>
  )
}
