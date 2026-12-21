import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useCan } from '../auth/useAdmin'
import { listSos } from './api'

/** SOS can't wait for someone to open the right page: every admin page polls this. */
export const SOS_REFRESH_MS = 5000
export const OPEN_SOS_KEY = ['admin', 'sos', 'open']

/** Open SOS alerts, polled on every page. A new one beeps and shows in the tab title. */
export function useOpenSos() {
  const canRespond = useCan('safety.respond')
  const open = useQuery({
    queryKey: OPEN_SOS_KEY,
    queryFn: () => listSos('open'),
    enabled: canRespond,
    refetchInterval: SOS_REFRESH_MS,
    refetchIntervalInBackground: true,
  })
  const count = open.data?.length ?? 0

  const seen = useRef(0)
  useEffect(() => {
    if (count > seen.current) beep()
    seen.current = count
    document.title = count > 0 ? `(${count}) SOS · Choloo Admin` : 'Choloo Admin'
  }, [count])

  return { canRespond, count }
}

/** A short alarm. Browsers may block sound until the page was clicked once; that's fine. */
function beep(): void {
  try {
    const audio = new AudioContext()
    const tone = audio.createOscillator()
    const gain = audio.createGain()
    tone.type = 'square'
    tone.frequency.value = 880
    gain.gain.value = 0.08
    tone.connect(gain).connect(audio.destination)
    tone.start()
    tone.stop(audio.currentTime + 0.6)
  } catch {
    // No audio available: the red banner and the tab title still show it.
  }
}
