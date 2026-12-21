import { Injectable } from '@nestjs/common'
import type { Place } from '@choloo/types'
import type { PlaceSearchOptions, PlacesProvider } from './places-provider.js'

/** A few well-known Dhaka places, so address search works without any API key. */
const LANDMARKS: Place[] = [
  { address: 'Dhanmondi 27, Dhaka', lat: 23.7465, lng: 90.3763 },
  { address: 'Gulshan 1 Circle, Dhaka', lat: 23.7806, lng: 90.4166 },
  { address: 'Gulshan 2 Circle, Dhaka', lat: 23.7925, lng: 90.4143 },
  { address: 'Banani 11, Dhaka', lat: 23.7937, lng: 90.4066 },
  { address: 'Uttara Sector 7, Dhaka', lat: 23.8759, lng: 90.3795 },
  { address: 'Mirpur 10 Circle, Dhaka', lat: 23.8069, lng: 90.3687 },
  { address: 'Motijheel, Dhaka', lat: 23.733, lng: 90.4172 },
  { address: 'Farmgate, Dhaka', lat: 23.7561, lng: 90.3872 },
  { address: 'Shahbag, Dhaka', lat: 23.738, lng: 90.3958 },
  { address: 'Mohakhali Bus Terminal, Dhaka', lat: 23.7783, lng: 90.4056 },
  { address: 'Hazrat Shahjalal International Airport, Dhaka', lat: 23.8433, lng: 90.3978 },
  { address: 'Kamalapur Railway Station, Dhaka', lat: 23.7326, lng: 90.4258 },
  { address: 'Bashundhara City Shopping Complex, Dhaka', lat: 23.7512, lng: 90.3908 },
  { address: 'Jamuna Future Park, Dhaka', lat: 23.8138, lng: 90.4244 },
  {
    address: 'Bangladesh University of Engineering and Technology (BUET), Dhaka',
    lat: 23.7265,
    lng: 90.3925,
  },
  { address: 'University of Dhaka, Dhaka', lat: 23.734, lng: 90.3927 },
]

/** Last resort: never down, but only knows a few landmarks. */
@Injectable()
export class LocalPlacesProvider implements PlacesProvider {
  readonly name = 'built-in'

  async search(query: string, _options: PlaceSearchOptions): Promise<Place[]> {
    const needle = query.trim().toLowerCase()
    return LANDMARKS.filter((place) => place.address.toLowerCase().includes(needle)).slice(0, 8)
  }
}
