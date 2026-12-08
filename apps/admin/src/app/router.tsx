import { Navigate, createBrowserRouter } from 'react-router'
import { LoginPage } from '../features/auth/LoginPage'
import { RequireAdmin } from '../features/auth/RequireAdmin'
import { HistoryPage } from '../features/rider/HistoryPage'
import { RiderLayout } from '../features/rider/RiderLayout'
import { RiderPage } from '../features/rider/RiderPage'
import { RiderSignInPage } from '../features/rider/RiderSignInPage'
import { SavedPlacesPage } from '../features/rider/SavedPlacesPage'
import { TripsPage } from '../features/trips/TripsPage'
import { AppLayout } from './AppLayout'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <RiderLayout />,
    children: [
      { index: true, element: <RiderPage /> },
      { path: 'history', element: <HistoryPage /> },
      { path: 'places', element: <SavedPlacesPage /> },
      { path: 'sign-in', element: <RiderSignInPage /> },
    ],
  },
  { path: '/admin/login', element: <LoginPage /> },
  {
    path: '/admin',
    element: (
      <RequireAdmin>
        <AppLayout />
      </RequireAdmin>
    ),
    children: [
      { index: true, element: <Navigate to="/admin/trips" replace /> },
      { path: 'trips', element: <TripsPage /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])
