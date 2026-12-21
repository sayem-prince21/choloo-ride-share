import type { Language } from '@choloo/types'
import type { Text } from '../notifications/trip-messages.js'

/** Longest preview of a message on the lock screen. */
const PREVIEW_CHARS = 120

const TITLES: Record<'rider' | 'driver', Record<Language, string>> = {
  // Who the message is *from*.
  driver: { bn: 'চালকের মেসেজ', en: 'Message from your driver' },
  rider: { bn: 'যাত্রীর মেসেজ', en: 'Message from your rider' },
}

export function newMessageText(from: 'rider' | 'driver', body: string, language: Language): Text {
  const preview = body.length > PREVIEW_CHARS ? `${body.slice(0, PREVIEW_CHARS - 1)}…` : body
  return { title: TITLES[from][language], body: preview }
}
