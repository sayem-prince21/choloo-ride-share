import type { Place } from '@choloo/types'
import { create } from 'zustand'
import { DEFAULT_DHAKA_PICKUP } from './fare'

interface RiderRouteState {
  pickup: Place
  destination: Place | undefined
  searchText: string
  pickMode: 'pickup' | 'dropoff'
  hasManuallyPickedPickup: boolean
  autoLocateAttempted: boolean
  setPickup: (place: Place, manual?: boolean) => void
  setDestination: (place: Place | undefined) => void
  setSearchText: (text: string) => void
  setPickMode: (mode: 'pickup' | 'dropoff') => void
  selectDestination: (place: Place) => void
  clearDestination: () => void
  swapRoute: () => void
  hydrateFromNav: (nav: { pickup?: Place; destination?: Place }) => void
  markAutoLocateAttempted: () => void
}

export const useRiderRouteStore = create<RiderRouteState>((set) => ({
  pickup: DEFAULT_DHAKA_PICKUP,
  destination: undefined,
  searchText: '',
  pickMode: 'dropoff',
  hasManuallyPickedPickup: false,
  autoLocateAttempted: false,
  setPickup: (place, manual = true) =>
    set((state) => ({
      pickup: place,
      hasManuallyPickedPickup: manual ? true : state.hasManuallyPickedPickup,
    })),
  setDestination: (destination) => set({ destination }),
  setSearchText: (searchText) => set({ searchText }),
  setPickMode: (pickMode) => set({ pickMode }),
  selectDestination: (place) =>
    set({
      destination: place,
      searchText: place.address,
    }),
  clearDestination: () =>
    set({
      destination: undefined,
      searchText: '',
    }),
  swapRoute: () =>
    set((state) => {
      if (!state.destination) return state
      return {
        pickup: state.destination,
        destination: state.pickup,
        searchText: state.pickup.address,
        hasManuallyPickedPickup: true,
      }
    }),
  hydrateFromNav: (nav) =>
    set((state) => ({
      pickup: nav.pickup ?? state.pickup,
      hasManuallyPickedPickup: nav.pickup ? true : state.hasManuallyPickedPickup,
      destination: nav.destination ?? state.destination,
      searchText: nav.destination ? nav.destination.address : state.searchText,
    })),
  markAutoLocateAttempted: () => set({ autoLocateAttempted: true }),
}))
