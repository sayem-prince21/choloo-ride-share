import { Navigate, createBrowserRouter } from 'react-router'
import { HistoryPage } from '../features/rider/HistoryPage'
import { RiderLayout } from '../features/rider/RiderLayout'
import { RiderPage } from '../features/rider/RiderPage'
import { RiderProfilePage } from '../features/rider/RiderProfilePage'
import { RiderSignInPage } from '../features/rider/RiderSignInPage'
import { SavedPlacesPage } from '../features/rider/SavedPlacesPage'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <RiderLayout />,
    children: [
      { index: true, element: <RiderPage /> },
      { path: 'history', element: <HistoryPage /> },
      { path: 'places', element: <SavedPlacesPage /> },
      { path: 'profile', element: <RiderProfilePage /> },
      { path: 'sign-in', element: <RiderSignInPage /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])
