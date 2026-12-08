import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router/dom'
import { useSession } from '../features/auth/session'
import { useRiderSession } from '../features/rider/session'
import { configureHttp } from '../shared/api/http'
import { router } from './router'

// Wire the session into the HTTP client once, at startup.
configureHttp({
  getToken: () => {
    if (window.location.pathname.startsWith('/admin')) {
      return useSession.getState().session?.accessToken
    }
    return useRiderSession.getState().session?.accessToken
  },
  onUnauthorized: () => {
    if (window.location.pathname.startsWith('/admin')) {
      useSession.getState().signOut()
    } else {
      useRiderSession.getState().signOut()
    }
  },
})

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } },
})

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}
