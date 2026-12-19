/**
 * The one place the admin talks to the API. Every feature's api.ts uses this,
 * so the base URL, auth header and error handling are never repeated.
 *
 * `shared/` must not import from `features/`, so the auth feature plugs itself
 * in through configureHttp() at startup (see app/App.tsx).
 */
const BASE_URL = import.meta.env.VITE_API_URL ?? '/api/v1'

interface HttpHooks {
  getToken: () => string | undefined
  onUnauthorized: () => void
}

let hooks: HttpHooks = { getToken: () => undefined, onUnauthorized: () => {} }

export function configureHttp(next: HttpHooks): void {
  hooks = next
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function http<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = hooks.getToken()
  const headers = new Headers(init.headers)
  if (init.body) headers.set('content-type', 'application/json')
  if (token) headers.set('authorization', `Bearer ${token}`)
  if (!headers.has('x-requested-with')) headers.set('x-requested-with', 'CholooRiderApp')

  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers,
    credentials: 'same-origin',
  })

  if (response.status === 401 && token && path !== '/auth/me') hooks.onUnauthorized()
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: unknown } | null
    const message = typeof body?.message === 'string' ? body.message : response.statusText
    throw new ApiError(response.status, message)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}
