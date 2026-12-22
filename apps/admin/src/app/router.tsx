import { Navigate, createBrowserRouter } from 'react-router'
import { DriverDetailPage } from '../features/drivers/DriverDetailPage'
import { DriversPage } from '../features/drivers/DriversPage'
import { AuditPage } from '../features/audit/AuditPage'
import { LoginPage } from '../features/auth/LoginPage'
import { RequireAdmin } from '../features/auth/RequireAdmin'
import { RequirePermission } from '../features/auth/RequirePermission'
import { DemandPage } from '../features/demand/DemandPage'
import { GpsPage } from '../features/gps/GpsPage'
import { PayoutsPage } from '../features/payouts/PayoutsPage'
import { PromosPage } from '../features/promos/PromosPage'
import { QuestsPage } from '../features/quests/QuestsPage'
import { SosPage } from '../features/safety/SosPage'
import { SystemPage } from '../features/system/SystemPage'
import { TeamPage } from '../features/team/TeamPage'
import { TicketDetailPage } from '../features/tickets/TicketDetailPage'
import { TicketsPage } from '../features/tickets/TicketsPage'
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
        path: 'drivers',
        element: (
          <RequirePermission permission="drivers.view">
            <DriversPage />
          </RequirePermission>
        ),
      },
      {
        path: 'drivers/:id',
        element: (
          <RequirePermission permission="drivers.view">
            <DriverDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'safety',
        element: (
          <RequirePermission permission="safety.respond">
            <SosPage />
          </RequirePermission>
        ),
      },
      {
        path: 'tickets',
        element: (
          <RequirePermission permission="tickets.handle">
            <TicketsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'tickets/:id',
        element: (
          <RequirePermission permission="tickets.handle">
            <TicketDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'promos',
        element: (
          <RequirePermission permission="promos.manage">
            <PromosPage />
          </RequirePermission>
        ),
      },
      {
        path: 'payouts',
        element: (
          <RequirePermission permission="payouts.manage">
            <PayoutsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'quests',
        element: (
          <RequirePermission permission="quests.manage">
            <QuestsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'demand',
        element: (
          <RequirePermission permission="trips.view">
            <DemandPage />
          </RequirePermission>
        ),
      },
      {
        path: 'gps',
        element: (
          <RequirePermission permission="drivers.view">
            <GpsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'system',
        element: (
          <RequirePermission permission="system.manage">
            <SystemPage />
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
