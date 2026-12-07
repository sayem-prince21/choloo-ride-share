import type { Language, TripStatus } from '@choloo/types'

export interface Text {
  title: string
  body: string
}

type Audience = 'rider' | 'driver'

const messages: Partial<Record<TripStatus, Partial<Record<Audience, Record<Language, Text>>>>> = {
  accepted: {
    rider: {
      bn: { title: 'চালক পাওয়া গেছে', body: 'আপনার রাইড কনফার্ম হয়েছে, চালক আসছেন।' },
      en: { title: 'Driver found', body: 'Your ride is confirmed and the driver is on the way.' },
    },
  },
  driver_arrived: {
    rider: {
      bn: { title: 'চালক পৌঁছে গেছেন', body: 'আপনার চালক পিকআপ পয়েন্টে অপেক্ষা করছেন।' },
      en: { title: 'Your driver has arrived', body: 'The driver is waiting at the pickup point.' },
    },
  },
  in_progress: {
    rider: {
      bn: { title: 'যাত্রা শুরু', body: 'আপনার যাত্রা শুরু হয়েছে। নিরাপদ যাত্রা কামনা করি।' },
      en: { title: 'Trip started', body: 'Your trip has started. Have a safe ride.' },
    },
  },
  completed: {
    rider: {
      bn: { title: 'গন্তব্যে পৌঁছেছেন', body: 'যাত্রা শেষ। চালককে রেটিং দিতে ভুলবেন না।' },
      en: { title: 'You have arrived', body: 'Trip complete. Please rate your driver.' },
    },
  },
  cancelled: {
    rider: {
      bn: { title: 'রাইড বাতিল', body: 'আপনার রাইডটি বাতিল হয়েছে।' },
      en: { title: 'Ride cancelled', body: 'Your ride was cancelled.' },
    },
    driver: {
      bn: { title: 'রাইড বাতিল', body: 'যাত্রী রাইডটি বাতিল করেছেন।' },
      en: { title: 'Ride cancelled', body: 'The rider cancelled this ride.' },
    },
  },
}

export function tripStatusText(
  status: TripStatus,
  audience: Audience,
  language: Language,
): Text | null {
  return messages[status]?.[audience]?.[language] ?? null
}

export function newOfferText(language: Language, distanceMeters: number): Text {
  const km = (distanceMeters / 1000).toFixed(1)
  return language === 'bn'
    ? { title: 'নতুন রাইড অনুরোধ', body: `পিকআপ আপনার ${km} কিমি দূরে। দ্রুত অ্যাপ খুলুন।` }
    : { title: 'New ride request', body: `Pickup is ${km} km away. Open the app to accept.` }
}
