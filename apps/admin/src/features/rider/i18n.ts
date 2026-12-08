import { create } from 'zustand'
import type { Language } from '@choloo/types'

const STORAGE_KEY = 'choloo.rider.language'

const DICTIONARY: Record<Language, Record<string, string>> = {
  bn: {
    'brand.name': 'চলো',
    'nav.ride': 'রাইড',
    'nav.history': 'আমার রাইড',
    'nav.places': 'সংরক্ষিত জায়গা',
    'nav.admin': 'অ্যাডমিন',
    'auth.phoneLabel': 'মোবাইল নম্বর',
    'auth.phonePlaceholder': '01XXXXXXXXX',
    'auth.sendCode': 'কোড পাঠান',
    'auth.codeLabel': '৬ সংখ্যার কোড',
    'auth.codeSentTo': '{{phone}} নম্বরে কোড পাঠানো হয়েছে (ডেমো কোড: 123456)',
    'auth.signIn': 'সাইন ইন',
    'auth.changeNumber': 'নম্বর বদলান',
    'common.wait': 'অপেক্ষা করুন…',
    'common.signOut': 'সাইন আউট',
    'common.signIn': 'সাইন ইন',
    'common.back': 'ফিরে যান',
    'error.generic': 'কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।',
    'fare.base': 'বেস ভাড়া',
    'fare.distance': 'দূরত্ব',
    'fare.time': 'সময়',
    'fare.surge': 'চাহিদা চার্জ',
    'fare.minimum': 'ন্যূনতম ভাড়া সমন্বয়',
    'fare.rounding': 'পূর্ণ টাকায় সমন্বয়',
    'fare.total': 'মোট',
    'signIn.title': 'চলো-তে স্বাগতম',
    'signIn.subtitle': 'রাইড নিতে আপনার মোবাইল নম্বর দিন',
    'trip.pickupLabel': 'পিকআপ',
    'trip.dropoffLabel': 'গন্তব্য',
    'trip.swapRoute': 'পিকআপ ও গন্তব্য বদলান',
    'trip.popularDestinations': 'জনপ্রিয় গন্তব্য',
    'trip.paymentMethod': 'পেমেন্ট মাধ্যম',
    'trip.pay.cash': 'ক্যাশ',
    'trip.pay.bkash': 'বিকাশ',
    'trip.pay.nagad': 'নগদ',
    'trip.whereTo': 'গন্তব্য খুঁজুন বা ম্যাপে ট্যাপ করুন',
    'trip.tapHint': 'ম্যাপের যেকোনো পয়েন্টে ক্লিক করে রুট ঠিক করুন',
    'trip.fareFinal': 'চূড়ান্ত ভাড়া: {{fare}}',
    'trip.fare': 'আনুমানিক ভাড়া: {{fare}}',
    'trip.driver': 'চালক',
    'trip.newDriver': 'নতুন চালক',
    'trip.callDriver': 'কল করুন',
    'trip.messageDriver': 'বার্তা পাঠান',
    'trip.quickReply1': 'আমি মূল গেটের সামনে আছি',
    'trip.quickReply2': '২ মিনিটের মধ্যে আসছি',
    'trip.messageSent': 'চালককে পাঠানো হয়েছে: "{{text}}"',
    'trip.callNotice': 'চালকের নম্বর: ০১৭১১-০০২২৩৩ (ডেমো কল)',
    'trip.destinationSet': 'গন্তব্য ঠিক হয়েছে',
    'trip.pinnedPlace': 'ম্যাপে বেছে নেওয়া জায়গা',
    'trip.currentLocation': 'আপনার বর্তমান অবস্থান',
    'trip.request': 'রাইড ডাকুন',
    'trip.cancel': 'রাইড বাতিল করুন',
    'trip.done': 'ঠিক আছে',
    'trip.nextStep': 'পরবর্তী ধাপ দেখুন',
    'trip.fareBreakdownToggle': 'ভাড়ার হিসাব দেখুন',
    'trip.selectVehicle': 'বাহন বেছে নিন',
    'trip.step.requested': 'অনুরোধ',
    'trip.step.accepted': 'নিশ্চিত',
    'trip.step.driver_arrived': 'উপস্থিত',
    'trip.step.in_progress': 'চলছে',
    'trip.status.requested': 'চালক খোঁজা হচ্ছে…',
    'trip.status.accepted': 'চালক আসছেন',
    'trip.status.driver_arrived': 'চালক পৌঁছে গেছেন',
    'trip.status.in_progress': 'যাত্রা চলছে',
    'trip.status.completed': 'যাত্রা শেষ',
    'trip.status.cancelled': 'রাইড বাতিল হয়েছে',
    'search.placeholder': 'কোথায় যাবেন? (যেমন: গুলশান, বনানী, মতিঝিল)',
    'search.empty': 'কোনো জায়গা পাওয়া যায়নি',
    'places.title': 'সংরক্ষিত জায়গা',
    'places.subtitle': 'দ্রুত রাইড নেওয়ার জন্য আপনার বাসা ও অফিস ঠিকানা সংরক্ষণ করুন।',
    'places.addTitle': 'নতুন জায়গা যোগ করুন',
    'places.pickLocation': 'এলাকা বেছে নিন',
    'places.customName': 'জায়গার নাম (যেমন: মায়ের বাসা)',
    'places.saveButton': 'সংরক্ষণ করুন',
    'places.home': 'বাসা',
    'places.work': 'অফিস',
    'places.other': 'অন্যান্য',
    'places.saveAsHome': 'বাসা হিসেবে রাখুন',
    'places.saveAsWork': 'অফিস হিসেবে রাখুন',
    'places.empty': 'এখনো কোনো জায়গা সংরক্ষণ করেননি।',
    'places.remove': 'মুছুন',
    'places.rideHere': 'এখানে যান',
    'history.title': 'আমার রাইড',
    'history.subtitle': 'আপনার সাম্প্রতিক ও সম্পন্ন হওয়া রাইডগুলোর তালিকা।',
    'history.empty': 'আপনি এখনো কোনো রাইড নেননি।',
    'history.filter.all': 'সবগুলো',
    'history.filter.completed': 'সম্পন্ন',
    'history.filter.cancelled': 'বাতিল',
    'history.totalRides': 'মোট রাইড',
    'history.totalDistance': 'মোট দূরত্ব',
    'history.totalSpent': 'মোট খরচ',
    'history.rebook': 'আবার বুক করুন',
    'rating.title': '{{name}}-কে কেমন লাগলো?',
    'rating.commentPlaceholder': 'কিছু লিখতে চান? (ঐচ্ছিক)',
    'rating.submit': 'রেটিং দিন',
    'rating.skip': 'এখন নয়',
    'vehicle.bike': 'বাইক',
    'vehicle.cng': 'সিএনজি',
    'vehicle.car': 'কার',
    'vehicle.bike.eta': '৩ মিনিট',
    'vehicle.cng.eta': '৫ মিনিট',
    'vehicle.car.eta': '৬ মিনিট',
    'vehicle.bike.cap': '১ জন',
    'vehicle.cng.cap': '৩ জন',
    'vehicle.car.cap': '৪ জন',
    'map.title': 'ঢাকা লাইভ ম্যাপ',
    'map.pickModePickup': 'পিকআপ ঠিক করুন',
    'map.pickModeDropoff': 'গন্তব্য ঠিক করুন',
    'map.zoomIn': 'জুম ইন',
    'map.zoomOut': 'জুম আউট',
    'map.resetView': 'রুট ফিট করুন',
    'map.myLocation': 'আমার অবস্থান',
    'map.style.street': 'রাস্তা',
    'map.style.osm': 'ওএসএম',
    'map.style.satellite': 'স্যাটেলাইট',
    'map.directionsToggle': 'রাস্তার ডিরেকশন',
    'map.roadLoading': 'রাস্তা খোঁজা হচ্ছে…',
    'map.dragHint': 'ম্যাপে ক্লিক করুন বা পিন ড্র্যাগ করে অবস্থান বদলান',
  },
  en: {
    'brand.name': 'Choloo',
    'nav.ride': 'Ride',
    'nav.history': 'My rides',
    'nav.places': 'Saved places',
    'nav.admin': 'Admin',
    'auth.phoneLabel': 'Mobile number',
    'auth.phonePlaceholder': '01XXXXXXXXX',
    'auth.sendCode': 'Send code',
    'auth.codeLabel': '6-digit code',
    'auth.codeSentTo': 'Code sent to {{phone}} (demo code: 123456)',
    'auth.signIn': 'Sign in',
    'auth.changeNumber': 'Change number',
    'common.wait': 'Please wait…',
    'common.signOut': 'Sign out',
    'common.signIn': 'Sign in',
    'common.back': 'Back',
    'error.generic': 'Something went wrong. Please try again.',
    'fare.base': 'Base fare',
    'fare.distance': 'Distance',
    'fare.time': 'Time',
    'fare.surge': 'High-demand charge',
    'fare.minimum': 'Minimum fare top-up',
    'fare.rounding': 'Rounding to whole taka',
    'fare.total': 'Total',
    'signIn.title': 'Welcome to Choloo',
    'signIn.subtitle': 'Enter your mobile number to get a ride',
    'trip.pickupLabel': 'Pickup',
    'trip.dropoffLabel': 'Destination',
    'trip.swapRoute': 'Swap pickup and destination',
    'trip.popularDestinations': 'Popular in Dhaka',
    'trip.paymentMethod': 'Payment',
    'trip.pay.cash': 'Cash',
    'trip.pay.bkash': 'bKash',
    'trip.pay.nagad': 'Nagad',
    'trip.whereTo': 'Search a place or tap the map',
    'trip.tapHint': 'Click any point or landmark on the map to set your route',
    'trip.fareFinal': 'Final fare: {{fare}}',
    'trip.fare': 'Estimated fare: {{fare}}',
    'trip.driver': 'Driver',
    'trip.newDriver': 'New driver',
    'trip.callDriver': 'Call driver',
    'trip.messageDriver': 'Message',
    'trip.quickReply1': 'I am waiting near the main gate',
    'trip.quickReply2': 'Coming down in 2 minutes',
    'trip.messageSent': 'Sent to driver: "{{text}}"',
    'trip.callNotice': 'Driver phone: 01711-002233 (demo)',
    'trip.destinationSet': 'Destination set',
    'trip.pinnedPlace': 'Place picked on the map',
    'trip.currentLocation': 'Dhanmondi 27, Dhaka',
    'trip.request': 'Request ride',
    'trip.cancel': 'Cancel ride',
    'trip.done': 'Done',
    'trip.nextStep': 'Advance trip step',
    'trip.fareBreakdownToggle': 'View fare breakdown',
    'trip.selectVehicle': 'Choose a ride',
    'trip.step.requested': 'Requested',
    'trip.step.accepted': 'Matched',
    'trip.step.driver_arrived': 'Arrived',
    'trip.step.in_progress': 'On trip',
    'trip.status.requested': 'Finding a driver…',
    'trip.status.accepted': 'Your driver is on the way',
    'trip.status.driver_arrived': 'Your driver has arrived',
    'trip.status.in_progress': 'On the way',
    'trip.status.completed': 'Trip finished',
    'trip.status.cancelled': 'Ride cancelled',
    'search.placeholder': 'Where to? (e.g. Gulshan, Banani, Motijheel)',
    'search.empty': 'No places found',
    'places.title': 'Saved places',
    'places.subtitle': 'Keep your Home and Work addresses ready for one-tap requests.',
    'places.addTitle': 'Add a new place',
    'places.pickLocation': 'Select area',
    'places.customName': 'Place label (e.g. Parents home)',
    'places.saveButton': 'Save place',
    'places.home': 'Home',
    'places.work': 'Work',
    'places.other': 'Other',
    'places.saveAsHome': 'Save as Home',
    'places.saveAsWork': 'Save as Work',
    'places.empty': "You haven't saved any places yet.",
    'places.remove': 'Remove',
    'places.rideHere': 'Go here',
    'history.title': 'My rides',
    'history.subtitle': 'Your recent and completed rides across Dhaka.',
    'history.empty': "You haven't taken any rides yet.",
    'history.filter.all': 'All',
    'history.filter.completed': 'Completed',
    'history.filter.cancelled': 'Cancelled',
    'history.totalRides': 'Total rides',
    'history.totalDistance': 'Distance',
    'history.totalSpent': 'Total spent',
    'history.rebook': 'Ride again',
    'rating.title': 'How was {{name}}?',
    'rating.commentPlaceholder': 'Anything to add? (optional)',
    'rating.submit': 'Submit rating',
    'rating.skip': 'Not now',
    'vehicle.bike': 'Bike',
    'vehicle.cng': 'CNG',
    'vehicle.car': 'Car',
    'vehicle.bike.eta': '3 min',
    'vehicle.cng.eta': '5 min',
    'vehicle.car.eta': '6 min',
    'vehicle.bike.cap': '1 seat',
    'vehicle.cng.cap': '3 seats',
    'vehicle.car.cap': '4 seats',
    'map.title': 'Dhaka Live Map',
    'map.pickModePickup': 'Set pickup',
    'map.pickModeDropoff': 'Set destination',
    'map.zoomIn': 'Zoom in',
    'map.zoomOut': 'Zoom out',
    'map.resetView': 'Fit route',
    'map.myLocation': 'My location',
    'map.style.street': 'Street',
    'map.style.osm': 'OSM',
    'map.style.satellite': 'Satellite',
    'map.directionsToggle': 'Directions',
    'map.roadLoading': 'Finding road route…',
    'map.dragHint': 'Click map or drag pins to adjust route',
  },
}

interface LanguageState {
  language: Language
  setLanguage: (language: Language) => void
  toggleLanguage: () => void
}

function readStoredLanguage(): Language {
  try {
    const val = localStorage.getItem(STORAGE_KEY)
    return val === 'en' || val === 'bn' ? val : 'bn'
  } catch {
    return 'bn'
  }
}

export const useLanguage = create<LanguageState>((set) => ({
  language: readStoredLanguage(),
  setLanguage: (language) => {
    try {
      localStorage.setItem(STORAGE_KEY, language)
    } catch {
      // Ignore storage errors in private mode.
    }
    set({ language })
  },
  toggleLanguage: () =>
    set((state) => {
      const next: Language = state.language === 'bn' ? 'en' : 'bn'
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch {
        // Ignore storage errors in private mode.
      }
      return { language: next }
    }),
}))

export function translate(
  language: Language,
  key: string,
  vars?: Record<string, string>,
): string {
  let text = DICTIONARY[language][key] ?? DICTIONARY.en[key] ?? key
  if (vars) {
    for (const [varKey, value] of Object.entries(vars)) {
      text = text.replaceAll(`{{${varKey}}}`, value)
    }
  }
  return text
}

export function useRiderI18n() {
  const language = useLanguage((s) => s.language)
  const setLanguage = useLanguage((s) => s.setLanguage)
  const toggleLanguage = useLanguage((s) => s.toggleLanguage)
  const t = (key: string, vars?: Record<string, string>) => translate(language, key, vars)
  return { language, setLanguage, toggleLanguage, t }
}
