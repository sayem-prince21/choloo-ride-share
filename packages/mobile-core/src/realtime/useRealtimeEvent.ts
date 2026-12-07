import { useEffect, useRef } from 'react'
import type { RealtimeClient } from './client'

/** Runs `handler` for every `event` the server pushes while the component is mounted. */
export function useRealtimeEvent<T>(
  client: RealtimeClient,
  event: string,
  handler: (payload: T) => void,
): void {
  const latest = useRef(handler)
  latest.current = handler
  useEffect(() => client.on<T>(event, (payload) => latest.current(payload)), [client, event])
}
