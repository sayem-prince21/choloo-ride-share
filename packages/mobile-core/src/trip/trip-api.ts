import type {
  AddTrustedContactInput,
  Heatmap,
  DriverQuest,
  DriverEarnings,
  EarningsRange,
  PayoutRequest,
  PayoutRequestInput,
  ScheduleRideInput,
  ScheduledRide,
  QuoteTripInput,
  TripQuote,
  Wallet,
  CreateTicketInput,
  Ticket,
  DriverStats,
  RaiseSosInput,
  SosReceipt,
  TripMessage,
  TripShareLink,
  TrustedContact,
  MyTripsQuery,
  RateTripInput,
  RequestTripInput,
  StartedPayment,
  Trip,
  TripOffer,
} from '@choloo/types'
import type { Http } from '../api/http'

/** Every trip endpoint the apps use. Rider-only and driver-only calls share one object. */
export function createTripApi(http: Http) {
  const post = <T>(path: string, body?: unknown, headers?: Record<string, string>) =>
    http<T>(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
      ...(headers && { headers }),
    })

  return {
    /**
     * Pass the same `idempotencyKey` when retrying one booking (after a timeout on a
     * weak network): the server then returns the first trip instead of making a second.
     */
    request: (input: RequestTripInput, idempotencyKey: string) =>
      post<Trip>('/trips', input, { 'Idempotency-Key': idempotencyKey }),
    /** Fare before booking, with a promo code's discount and the rider's credit. */
    quote: (input: QuoteTripInput) => post<TripQuote>('/trips/quote', input),
    get: (id: string) => http<Trip>(`/trips/${id}`),
    // Booked-ahead rides
    scheduleRide: (input: ScheduleRideInput, idempotencyKey: string) =>
      post<ScheduledRide>('/scheduled-rides', input, { 'Idempotency-Key': idempotencyKey }),
    scheduledRides: () => http<ScheduledRide[]>('/scheduled-rides'),
    cancelScheduled: (id: string) =>
      http<ScheduledRide>(`/scheduled-rides/${id}`, { method: 'DELETE' }),
    // Rider credit and referrals
    wallet: () => http<Wallet>('/me/wallet'),
    applyReferral: (code: string) => post<void>('/me/referral', { code }),
    active: () => http<Trip | null>('/trips/active'),
    mine: (query: Partial<MyTripsQuery> = {}) => {
      const params = new URLSearchParams()
      if (query.limit) params.set('limit', String(query.limit))
      if (query.before) params.set('before', query.before)
      return http<Trip[]>(`/trips/me?${params}`)
    },
    cancel: (id: string) => post<Trip>(`/trips/${id}/cancel`),
    rate: (id: string, input: RateTripInput) => post<Trip>(`/trips/${id}/rating`, input),
    // Chat (both sides)
    messages: (id: string) => http<TripMessage[]>(`/trips/${id}/messages`),
    /** Same key for retries of one message, so a weak network never sends it twice. */
    sendMessage: (id: string, body: string, idempotencyKey: string) =>
      post<TripMessage>(`/trips/${id}/messages`, { body }, { 'Idempotency-Key': idempotencyKey }),
    markRead: (id: string) => post<void>(`/trips/${id}/messages/read`),
    // Safety (both sides)
    share: (id: string, notifyContacts: boolean) =>
      post<TripShareLink>(`/trips/${id}/share`, { notifyContacts }),
    stopSharing: (id: string) => http<void>(`/trips/${id}/share`, { method: 'DELETE' }),
    /** Same key for retries of one press. */
    sos: (id: string, input: RaiseSosInput, idempotencyKey: string) =>
      post<SosReceipt>(`/trips/${id}/sos`, input, { 'Idempotency-Key': idempotencyKey }),
    contacts: () => http<TrustedContact[]>('/me/trusted-contacts'),
    addContact: (input: AddTrustedContactInput) =>
      post<TrustedContact>('/me/trusted-contacts', input),
    removeContact: (id: string) => http<void>(`/me/trusted-contacts/${id}`, { method: 'DELETE' }),
    // Help (tickets)
    tickets: () => http<Ticket[]>('/tickets'),
    ticket: (id: string) => http<Ticket>(`/tickets/${id}`),
    createTicket: (input: CreateTicketInput, idempotencyKey: string) =>
      post<Ticket>('/tickets', input, { 'Idempotency-Key': idempotencyKey }),
    replyTicket: (id: string, body: string, idempotencyKey: string) =>
      post<Ticket>(`/tickets/${id}/messages`, { body }, { 'Idempotency-Key': idempotencyKey }),
    /** The 4-digit code the rider tells the driver at pickup. */
    pickupPin: (id: string) => http<{ pin: string }>(`/trips/${id}/pickup-pin`),
    /** After the trip: pay online. Same key for retries of one attempt. */
    startPayment: (id: string, method: 'bkash' | 'card', idempotencyKey: string) =>
      post<StartedPayment>(
        `/trips/${id}/payments`,
        { method },
        { 'Idempotency-Key': idempotencyKey },
      ),
    // Driver side
    cashReceived: (id: string, idempotencyKey: string) =>
      post<void>(`/trips/${id}/payments/cash-received`, undefined, {
        'Idempotency-Key': idempotencyKey,
      }),
    offers: () => http<TripOffer[]>('/trips/offers'),
    accept: (id: string) => post<Trip>(`/trips/${id}/accept`),
    reject: (id: string) => post<void>(`/trips/${id}/reject`),
    /** During the ride: the driver reached stop `position` (1, 2, 3). */
    stopArrived: (id: string, position: number) =>
      post<Trip>(`/trips/${id}/stops/${position}/arrived`),
    arrived: (id: string) => post<Trip>(`/trips/${id}/arrived`),
    /** Needs the rider's pickup PIN. */
    start: (id: string, pin: string) => post<Trip>(`/trips/${id}/start`, { pin }),
    myStats: () => http<DriverStats>('/drivers/me/stats'),
    quests: () => http<DriverQuest[]>('/drivers/me/quests'),
    /** Busy areas near this point (driver). */
    heatmap: (lat: number, lng: number) =>
      http<Heatmap>(`/drivers/me/heatmap?lat=${lat}&lng=${lng}`),
    earnings: (range: EarningsRange) => http<DriverEarnings>(`/drivers/me/earnings?range=${range}`),
    requestPayout: (input: PayoutRequestInput, idempotencyKey: string) =>
      post<PayoutRequest>('/drivers/me/payout-requests', input, {
        'Idempotency-Key': idempotencyKey,
      }),
    complete: (id: string) => post<Trip>(`/trips/${id}/complete`),
  }
}
export type TripApi = ReturnType<typeof createTripApi>

/** A random key for one user action (one booking). Not a secret, only unique. */
export function newIdempotencyKey(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}
