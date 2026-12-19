import { useEffect } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router/dom'
import { getRiderMe } from '../features/rider/api'
import { useRiderSession } from '../features/rider/session'
import { configureHttp } from '../shared/api/http'
import { router } from './router'

// Wire the passenger session into the shared HTTP client once at startup.
configureHttp({
  getToken: () => useRiderSession.getState().session?.accessToken,
  onUnauthorized: () => {
    useRiderSession.getState().signOut()
  },
})

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } },
})

function SessionBootstrap() {
  useEffect(() => {
    let active = true
    getRiderMe()
      .then((result) => {
        if (!active) return
        const currentToken = useRiderSession.getState().session?.accessToken ?? ''
        useRiderSession.getState().signIn({ accessToken: currentToken, user: result.user })
      })
      .catch(() => {
        if (!active) return
        useRiderSession.getState().setAuthReady(true)
      })
    return () => {
      active = false
    }
  }, [])

  return null
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionBootstrap />
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}
