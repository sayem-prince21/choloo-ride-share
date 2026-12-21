import type { KycStatus, Language } from '@choloo/types'
import type { Text } from '../notifications/trip-messages.js'

const messages: Partial<Record<KycStatus, Record<Language, Text>>> = {
  approved: {
    bn: { title: 'আপনার অ্যাকাউন্ট অনুমোদিত', body: 'অভিনন্দন! এখন অনলাইনে গিয়ে রাইড নিতে পারবেন।' },
    en: {
      title: 'Your account is approved',
      body: 'Congratulations! You can go online and take rides now.',
    },
  },
  rejected: {
    bn: {
      title: 'কাগজপত্রে সংশোধন দরকার',
      body: 'কী ঠিক করতে হবে তা অ্যাপে দেখুন, তারপর আবার জমা দিন।',
    },
    en: {
      title: 'Your documents need changes',
      body: 'See what to fix in the app, then submit again.',
    },
  },
  suspended: {
    bn: { title: 'অ্যাকাউন্ট সাময়িক বন্ধ', body: 'কারণ জানতে অ্যাপ খুলুন বা সাপোর্টে যোগাযোগ করুন।' },
    en: { title: 'Account suspended', body: 'Open the app to see why, or contact support.' },
  },
}

export function kycStatusText(status: KycStatus, language: Language): Text | null {
  return messages[status]?.[language] ?? null
}
