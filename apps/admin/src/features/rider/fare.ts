import { POISHA_PER_TAKA } from '@choloo/types'
import type {
  Coordinates,
  FareBreakdown,
  Language,
  Place,
  Poisha,
  VehicleType,
} from '@choloo/types'

export interface DhakaSpot extends Place {
  id: string
  shortLabelBn: string
  shortLabelEn: string
}

export const DEFAULT_DHAKA_PICKUP: Place = {
  address: 'Dhanmondi 27, Dhaka',
  lat: 23.7465,
  lng: 90.3763,
}

export const DHAKA_MAP_SPOTS: DhakaSpot[] = [
  {
    id: 'uttara',
    address: 'Uttara Sector 7, Dhaka',
    lat: 23.8759,
    lng: 90.3795,
    shortLabelBn: 'উত্তরা',
    shortLabelEn: 'Uttara',
  },
  {
    id: 'airport',
    address: 'Hazrat Shahjalal International Airport, Dhaka',
    lat: 23.8433,
    lng: 90.3978,
    shortLabelBn: 'এয়ারপোর্ট',
    shortLabelEn: 'Airport',
  },
  {
    id: 'mirpur',
    address: 'Mirpur 10 Circle, Dhaka',
    lat: 23.8069,
    lng: 90.3687,
    shortLabelBn: 'মিরপুর ১০',
    shortLabelEn: 'Mirpur 10',
  },
  {
    id: 'jamuna',
    address: 'Jamuna Future Park, Dhaka',
    lat: 23.8138,
    lng: 90.4244,
    shortLabelBn: 'যমুনা পার্ক',
    shortLabelEn: 'Jamuna Park',
  },
  {
    id: 'banani',
    address: 'Banani 11, Dhaka',
    lat: 23.7937,
    lng: 90.4066,
    shortLabelBn: 'বনানী ১১',
    shortLabelEn: 'Banani 11',
  },
  {
    id: 'gulshan2',
    address: 'Gulshan 2 Circle, Dhaka',
    lat: 23.7925,
    lng: 90.4143,
    shortLabelBn: 'গুলশান ২',
    shortLabelEn: 'Gulshan 2',
  },
  {
    id: 'gulshan1',
    address: 'Gulshan 1 Circle, Dhaka',
    lat: 23.7806,
    lng: 90.4166,
    shortLabelBn: 'গুলশান ১',
    shortLabelEn: 'Gulshan 1',
  },
  {
    id: 'mohakhali',
    address: 'Mohakhali Bus Terminal, Dhaka',
    lat: 23.7783,
    lng: 90.4056,
    shortLabelBn: 'মহাখালী',
    shortLabelEn: 'Mohakhali',
  },
  {
    id: 'farmgate',
    address: 'Farmgate, Dhaka',
    lat: 23.7561,
    lng: 90.3872,
    shortLabelBn: 'ফার্মগেট',
    shortLabelEn: 'Farmgate',
  },
  {
    id: 'dhanmondi',
    address: 'Dhanmondi 27, Dhaka',
    lat: 23.7465,
    lng: 90.3763,
    shortLabelBn: 'ধানমন্ডি ২৭',
    shortLabelEn: 'Dhanmondi 27',
  },
  {
    id: 'bashundhara',
    address: 'Bashundhara City Shopping Complex, Dhaka',
    lat: 23.7512,
    lng: 90.3908,
    shortLabelBn: 'বসুন্ধরা সিটি',
    shortLabelEn: 'Bashundhara City',
  },
  {
    id: 'shahbag',
    address: 'Shahbag, Dhaka',
    lat: 23.738,
    lng: 90.3958,
    shortLabelBn: 'শাহবাগ',
    shortLabelEn: 'Shahbag',
  },
  {
    id: 'du',
    address: 'University of Dhaka, Dhaka',
    lat: 23.734,
    lng: 90.3927,
    shortLabelBn: 'ঢাবি / টিএসসি',
    shortLabelEn: 'DU / TSC',
  },
  {
    id: 'buet',
    address: 'Bangladesh University of Engineering and Technology (BUET), Dhaka',
    lat: 23.7265,
    lng: 90.3925,
    shortLabelBn: 'বুয়েট',
    shortLabelEn: 'BUET',
  },
  {
    id: 'motijheel',
    address: 'Motijheel, Dhaka',
    lat: 23.733,
    lng: 90.4172,
    shortLabelBn: 'মতিঝিল',
    shortLabelEn: 'Motijheel',
  },
  {
    id: 'kamalapur',
    address: 'Kamalapur Railway Station, Dhaka',
    lat: 23.7326,
    lng: 90.4258,
    shortLabelBn: 'কমলাপুর',
    shortLabelEn: 'Kamalapur',
  },
]

const FARE_TABLE: Record<
  VehicleType,
  { baseFare: Poisha; perKm: Poisha; perMinute: Poisha; minimumFare: Poisha }
> = {
  bike: { baseFare: 2000, perKm: 1200, perMinute: 100, minimumFare: 4000 },
  cng: { baseFare: 3000, perKm: 1800, perMinute: 150, minimumFare: 6000 },
  car: { baseFare: 5000, perKm: 3000, perMinute: 300, minimumFare: 12000 },
}

export function haversineMeters(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6_371_000
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

export function estimateFareBreakdown(
  vehicleType: VehicleType,
  distanceMeters: number,
): FareBreakdown {
  const rule = FARE_TABLE[vehicleType]
  const speedMetersPerSec = vehicleType === 'bike' ? 7.5 : vehicleType === 'cng' ? 6.0 : 5.5
  const durationSeconds = Math.max(180, Math.round(distanceMeters / speedMetersPerSec))
  const baseFare = rule.baseFare
  const distanceFare = Math.round((rule.perKm * distanceMeters) / 1000)
  const timeFare = Math.round((rule.perMinute * durationSeconds) / 60)
  const subtotal = baseFare + distanceFare + timeFare
  const minimumFareAdjustment = Math.max(rule.minimumFare - subtotal, 0)
  const beforeRounding = subtotal + minimumFareAdjustment
  const total = Math.ceil(beforeRounding / 100) * 100
  return {
    baseFare,
    distanceFare,
    timeFare,
    surge: 0,
    minimumFareAdjustment,
    rounding: total - beforeRounding,
    total,
  }
}

export function formatRiderTaka(poisha: Poisha, language: Language): string {
  const taka = Math.round(poisha / POISHA_PER_TAKA)
  const formatted = new Intl.NumberFormat(language === 'bn' ? 'bn-BD' : 'en-BD').format(taka)
  return `৳${formatted}`
}

export function formatRiderKm(meters: number, language: Language): string {
  const km = (meters / 1000).toFixed(1)
  if (language === 'bn') {
    const localized = new Intl.NumberFormat('bn-BD', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(meters / 1000)
    return `${localized} কিমি`
  }
  return `${km} km`
}

export function nearestDhakaArea(coords: Coordinates, language: Language): string {
  let best = DHAKA_MAP_SPOTS[0]
  let bestDist = Infinity
  for (const spot of DHAKA_MAP_SPOTS) {
    const d = haversineMeters(coords, spot)
    if (d < bestDist) {
      bestDist = d
      best = spot
    }
  }
  if (!best) return language === 'bn' ? 'ঢাকা' : 'Dhaka'
  return language === 'bn' ? `নিকটস্থ ${best.shortLabelBn}, ঢাকা` : `Near ${best.shortLabelEn}, Dhaka`
}
