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
  /** Renews the access token after a 401. True when the request may be retried. */
  refresh: () => Promise<boolean>
  onUnauthorized: () => void
}

let hooks: HttpHooks = {
  getToken: () => undefined,
  refresh: async () => false,
  onUnauthorized: () => {},
}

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

export async function http<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const token = hooks.getToken()
  const headers = new Headers(init.headers)
  if (init.body) headers.set('content-type', 'application/json')
  if (token) headers.set('authorization', `Bearer ${token}`)

  const response = await fetch(`${BASE_URL}${path}`, { ...init, headers })

  if (response.status === 401 && token) {
    if (!retried && (await hooks.refresh())) return http<T>(path, init, true)
    hooks.onUnauthorized()
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: unknown } | null
    const message = typeof body?.message === 'string' ? body.message : response.statusText
    throw new ApiError(response.status, message)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}

/** POST without the auth header or the refresh logic (used by the refresh itself). */
export async function postPublic<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new ApiError(response.status, response.statusText)
  return (response.status === 204 ? undefined : await response.json()) as T
}
