import { io } from 'socket.io-client'
import type { Socket } from 'socket.io-client'

type Handler = (payload: unknown) => void

export interface RealtimeClient {
  /** Connects (or reconnects with a fresh token). Safe to call repeatedly. */
  connect: (token: string) => void
  disconnect: () => void
  /** Returns an unsubscribe function. */
  on: <T>(event: string, handler: (payload: T) => void) => () => void
}

/**
 * One socket per app. `apiUrl` is the REST base URL (…/api/v1); the socket lives
 * on the same host under /realtime. Handlers are kept here, not on the socket,
 * so they survive reconnects and token changes.
 */
export function createRealtimeClient(
  apiUrl: string,
  /** Called when the server refuses the token (it expired while offline): renew it. */
  onAuthError?: () => void,
): RealtimeClient {
  const origin = new URL(apiUrl).origin
  const handlers = new Map<string, Set<Handler>>()
  let socket: Socket | null = null
  let currentToken: string | null = null

  return {
    connect(token) {
      if (socket && currentToken === token) return
      currentToken = token
      if (socket) {
        // A renewed access token: keep the live connection, use the new token
        // the next time the socket has to reconnect.
        socket.auth = { token }
        // A refused handshake is not retried by socket.io: start again ourselves.
        if (!socket.connected && !socket.active) socket.connect()
        return
      }
      socket = io(origin, {
        path: '/realtime',
        auth: { token },
        transports: ['websocket'],
        reconnectionDelayMax: 10_000,
      })
      socket.on('connect_error', (error: Error) => {
        if (/token/i.test(error.message)) onAuthError?.()
      })
      socket.onAny((event: string, payload: unknown) => {
        handlers.get(event)?.forEach((handler) => handler(payload))
      })
    },
    disconnect() {
      socket?.disconnect()
      socket = null
      currentToken = null
    },
    on(event, handler) {
      const set = handlers.get(event) ?? new Set<Handler>()
      handlers.set(event, set)
      set.add(handler as Handler)
      return () => set.delete(handler as Handler)
    },
  }
}
