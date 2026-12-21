import { Navigate, createBrowserRouter } from 'react-router'
import { AuditPage } from '../features/audit/AuditPage'
import { LoginPage } from '../features/auth/LoginPage'
import { RequireAdmin } from '../features/auth/RequireAdmin'
import { RequirePermission } from '../features/auth/RequirePermission'
import { TeamPage } from '../features/team/TeamPage'
import { TripsPage } from '../features/trips/TripsPage'
import { AppLayout } from './AppLayout'

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    path: '/',
    element: (
      <RequireAdmin>
        <AppLayout />
      </RequireAdmin>
    ),
    children: [
      { index: true, element: <Navigate to="/trips" replace /> },
      {
        path: 'trips',
        element: (
          <RequirePermission permission="trips.view">
            <TripsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'team',
        element: (
          <RequirePermission permission="team.manage">
            <TeamPage />
          </RequirePermission>
        ),
      },
      {
        path: 'audit',
        element: (
          <RequirePermission permission="audit.view">
            <AuditPage />
          </RequirePermission>
        ),
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])
