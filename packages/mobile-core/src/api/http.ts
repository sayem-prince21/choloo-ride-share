export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** Thrown when the phone has no connection or the server cannot be reached. */
export class NetworkError extends Error {
  constructor() {
    super('No connection to the server')
    this.name = 'NetworkError'
  }
}

export interface HttpClientOptions {
  baseUrl: string
  getToken: () => string | undefined
  onUnauthorized: () => void
  /** Mobile networks stall; never let a request hang forever. */
  timeoutMs?: number
}

export type Http = <T>(path: string, init?: RequestInit) => Promise<T>

/** Each app creates one client at startup (see src/shared/api.ts in each app). */
export function createHttpClient(options: HttpClientOptions): Http {
  const { baseUrl, getToken, onUnauthorized, timeoutMs = 15_000 } = options

  return async function http<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = getToken()
    const headers = new Headers(init.headers)
    if (init.body) headers.set('content-type', 'application/json')
    if (token) headers.set('authorization', `Bearer ${token}`)

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let response: Response
    try {
      response = await fetch(`${baseUrl}${path}`, { ...init, headers, signal: controller.signal })
    } catch {
      throw new NetworkError()
    } finally {
      clearTimeout(timer)
    }

    if (response.status === 401 && token) onUnauthorized()
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { message?: unknown } | null
      const message = typeof body?.message === 'string' ? body.message : `HTTP ${response.status}`
      throw new ApiError(response.status, message)
    }
    return (response.status === 204 ? undefined : await response.json()) as T
  }
}
