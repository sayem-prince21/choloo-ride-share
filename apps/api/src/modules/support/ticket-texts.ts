import type { Language } from '@choloo/types'
import type { Text } from '../notifications/trip-messages.js'

const PREVIEW_CHARS = 120
const preview = (body: string) =>
  body.length > PREVIEW_CHARS ? `${body.slice(0, PREVIEW_CHARS - 1)}…` : body

export function ticketReplyText(code: string, body: string, language: Language): Text {
  return {
    title: language === 'bn' ? `চলো সাপোর্ট · ${code}` : `Choloo support · ${code}`,
    body: preview(body),
  }
}

export function ticketResolvedText(code: string, language: Language): Text {
  return language === 'bn'
    ? { title: `${code} সমাধান হয়েছে`, body: 'আরও কিছু জানাতে চাইলে টিকেটে উত্তর দিন।' }
    : { title: `${code} resolved`, body: 'Reply to the ticket if you need anything else.' }
}

/** To the driver of the ride: a rider left something behind. */
export function lostItemText(item: string, code: string, language: Language): Text {
  return language === 'bn'
    ? {
        title: 'যাত্রী একটি জিনিস ফেলে গেছেন',
        body: `"${preview(item)}"। পেলে নিরাপদে রাখুন, সাপোর্ট টিম যোগাযোগ করবে (${code})।`,
      }
    : {
        title: 'A rider left something behind',
        body: `"${preview(item)}". If you find it, keep it safe; support will contact you (${code}).`,
      }
}
