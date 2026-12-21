import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router/dom'
import { useSession } from '../features/auth/session'
import { configureHttp } from '../shared/api/http'
import { router } from './router'

// Wire the session into the HTTP client once, at startup.
configureHttp({
  getToken: () => useSession.getState().session?.accessToken,
  refresh: () => useSession.getState().refresh(),
  onUnauthorized: () => useSession.getState().signOut(),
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
