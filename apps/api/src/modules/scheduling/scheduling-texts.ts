import type { Language } from '@choloo/types'
import type { Text } from '../notifications/trip-messages.js'

export function dispatchedText(language: Language): Text {
  return language === 'bn'
    ? { title: 'আপনার নির্ধারিত রাইড', body: 'চালক খোঁজা হচ্ছে। চালক পেলে সাথে সাথে জানাব।' }
    : {
        title: 'Your scheduled ride',
        body: "We're finding a driver now and will tell you as soon as one accepts.",
      }
}

export function promoDroppedText(language: Language): Text {
  return language === 'bn'
    ? {
        title: 'আপনার নির্ধারিত রাইড',
        body: 'চালক খোঁজা হচ্ছে। প্রোমো কোডটি আর কাজ করছে না, তাই পুরো ভাড়া লাগবে।',
      }
    : {
        title: 'Your scheduled ride',
        body: 'Finding a driver now. The promo code no longer works, so the full fare applies.',
      }
}

export function failedText(language: Language): Text {
  return language === 'bn'
    ? {
        title: 'নির্ধারিত রাইড পাঠানো যায়নি',
        body: 'আপনার আরেকটি রাইড চলছিল। দরকার হলে এখনই নতুন রাইড বুক করুন।',
      }
    : {
        title: "Your scheduled ride couldn't start",
        body: 'Another ride of yours was in progress. Book a new ride if you still need one.',
      }
}
