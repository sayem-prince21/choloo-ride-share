/**
 * The whole database schema in one place. `npm run db:generate` turns changes here
 * into a SQL migration under ./drizzle — review it, then `npm run db:migrate`.
 */
import type { FareBreakdown } from '@choloo/types'
import {
  ADMIN_ROLES,
  AUDIT_ACTIONS,
  GPS_FLAG_KINDS,
  CHAT_MESSAGE_MAX,
  DRIVER_STATUSES,
  KYC_DOCUMENT_STATUSES,
  KYC_DOCUMENT_TYPES,
  KYC_STATUSES,
  LEDGER_ACCOUNTS,
  LEDGER_DIRECTIONS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYOUT_STATUSES,
  SOS_STATUSES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  SAVED_PLACE_LABELS,
  SCHEDULED_RIDE_STATUSES,
  TRIP_STATUSES,
  USER_ROLES,
  VEHICLE_TYPES,
} from '@choloo/types'
import { sql } from 'drizzle-orm'
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  geometry,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const userRole = pgEnum('user_role', USER_ROLES)
export const adminRole = pgEnum('admin_role', ADMIN_ROLES)
export const auditAction = pgEnum('audit_action', AUDIT_ACTIONS)
export const gpsFlagKind = pgEnum('gps_flag_kind', GPS_FLAG_KINDS)
export const vehicleType = pgEnum('vehicle_type', VEHICLE_TYPES)
export const driverStatus = pgEnum('driver_status', DRIVER_STATUSES)
export const tripStatus = pgEnum('trip_status', TRIP_STATUSES)
export const kycStatus = pgEnum('kyc_status', KYC_STATUSES)
export const kycDocumentType = pgEnum('kyc_document_type', KYC_DOCUMENT_TYPES)
export const kycDocumentStatus = pgEnum('kyc_document_status', KYC_DOCUMENT_STATUSES)
export const paymentMethod = pgEnum('payment_method', PAYMENT_METHODS)
export const paymentStatus = pgEnum('payment_status', PAYMENT_STATUSES)
export const ledgerAccount = pgEnum('ledger_account', LEDGER_ACCOUNTS)
export const ledgerDirection = pgEnum('ledger_direction', LEDGER_DIRECTIONS)

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

/** A point stored as PostGIS geometry in WGS 84 (the GPS coordinate system). */
const point = (name: string) => geometry(name, { type: 'point', mode: 'xy', srid: 4326 })

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    phone: varchar('phone', { length: 11 }).notNull().unique(),
    name: text('name'),
    role: userRole('role').notNull().default('rider'),
    /** Only admins have one, and every admin must. */
    adminRole: adminRole('admin_role'),
    /** The rider's own code to invite friends; made the first time they open their wallet. */
    referralCode: varchar('referral_code', { length: 10 }).unique(),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      'users_admin_role_only_for_admins',
      sql`(${table.role} = 'admin') = (${table.adminRole} IS NOT NULL)`,
    ),
  ],
)

/**
 * The driver profile: one row per user with role `driver`. Their vehicles are in
 * `vehicles`, their documents in `kyc_documents`.
 */
export const drivers = pgTable('drivers', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  photoUrl: text('photo_url'),
  /** Filled in during verification. */
  licenseNumber: text('license_number'),
  /** BRTA ride-sharing enlistment certificate number. */
  brtaCertificateNumber: text('brta_certificate_number'),
  status: driverStatus('status').notNull().default('offline'),
  /** Only `approved` drivers may go online (see packages/types/src/kyc.ts). */
  kycStatus: kycStatus('kyc_status').notNull().default('incomplete'),
  /** Shown to the driver when rejected or suspended. */
  kycStatusReason: text('kyc_status_reason'),
  kycSubmittedAt: timestamp('kyc_submitted_at', { withTimezone: true }),
  kycReviewedBy: uuid('kyc_reviewed_by').references(() => users.id),
  kycReviewedAt: timestamp('kyc_reviewed_at', { withTimezone: true }),
  /** Set when repeated fake-GPS signs keep the driver offline until an admin releases them. */
  gpsHoldSince: timestamp('gps_hold_since', { withTimezone: true }),
  createdAt: createdAt(),
})

/** A driver's bike, car or CNG. A driver drives one active vehicle at a time. */
export const vehicles = pgTable(
  'vehicles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.userId, { onDelete: 'cascade' }),
    type: vehicleType('type').notNull(),
    plateNumber: text('plate_number').notNull(),
    model: text('model'),
    color: text('color'),
    registrationNumber: text('registration_number'),
    taxTokenExpiresOn: date('tax_token_expires_on'),
    fitnessExpiresOn: date('fitness_expires_on'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('vehicles_plate_number_idx').on(table.plateNumber),
    uniqueIndex('vehicles_one_active_per_driver_idx')
      .on(table.driverId)
      .where(sql`${table.isActive}`),
  ],
)

/**
 * Uploaded verification documents. The file itself lives in private object storage
 * under `storage_key`; only short-lived signed URLs ever leave the server. A new upload
 * of the same type does not replace the old row: the newest one counts, the rest is history.
 */
export const kycDocuments = pgTable(
  'kyc_documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.userId, { onDelete: 'cascade' }),
    /** Set for vehicle papers (registration, tax token, fitness). */
    vehicleId: uuid('vehicle_id').references(() => vehicles.id, { onDelete: 'set null' }),
    type: kycDocumentType('type').notNull(),
    storageKey: text('storage_key').notNull(),
    contentType: varchar('content_type', { length: 100 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    status: kycDocumentStatus('status').notNull().default('submitted'),
    rejectionReason: text('rejection_reason'),
    reviewedBy: uuid('reviewed_by').references(() => users.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index('kyc_documents_driver_type_idx').on(table.driverId, table.type, table.createdAt),
  ],
)

export const trips = pgTable(
  'trips',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    riderId: uuid('rider_id')
      .notNull()
      .references(() => users.id),
    driverId: uuid('driver_id').references(() => users.id),
    vehicleType: vehicleType('vehicle_type').notNull(),
    status: tripStatus('status').notNull().default('requested'),
    pickupAddress: text('pickup_address').notNull(),
    pickupPoint: point('pickup_point').notNull(),
    dropoffAddress: text('dropoff_address').notNull(),
    dropoffPoint: point('dropoff_point').notNull(),
    quotedFarePoisha: integer('quoted_fare_poisha').notNull(),
    paymentMethod: paymentMethod('payment_method').notNull().default('cash'),
    /** The booked-ahead ride this trip was made from; unique, so a retried dispatch can't make two. */
    scheduledRideId: uuid('scheduled_ride_id').unique(),
    /** Promo reserved at booking and the discount it gives (platform-paid). */
    promoId: uuid('promo_id'),
    discountPoisha: integer('discount_poisha').notNull().default(0),
    /** Use the rider's credit when the ride ends; how much was used. */
    useCredit: boolean('use_credit').notNull().default(true),
    creditPoisha: integer('credit_poisha').notNull().default(0),
    /**
     * 4 digits the rider tells the driver at pickup; the driver can start the trip only
     * with it. Only ever sent to the rider.
     */
    pickupPin: varchar('pickup_pin', { length: 4 }),
    /** Null only for trips created before breakdowns were stored. */
    fareBreakdown: jsonb('fare_breakdown').$type<FareBreakdown>(),
    distanceMeters: integer('distance_meters').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  },
  (table) => [
    // Promo and credit together can never pay more than the fare.
    check(
      'trips_discount_credit_within_fare',
      sql`${table.discountPoisha} >= 0 AND ${table.creditPoisha} >= 0 AND ${table.discountPoisha} + ${table.creditPoisha} <= ${table.quotedFarePoisha}`,
    ),
    // Ride history pages: one person's trips, newest first.
    index('trips_rider_requested_idx').on(table.riderId, table.requestedAt.desc()),
    index('trips_driver_requested_idx').on(table.driverId, table.requestedAt.desc()),
    // A rider has at most one trip that isn't finished. Enforced here because two
    // requests arriving at the same moment would both pass a check in code.
    uniqueIndex('trips_one_active_per_rider_idx')
      .on(table.riderId)
      .where(sql`${table.status} IN ('requested', 'accepted', 'driver_arrived', 'in_progress')`),
    // …and a driver at most one trip they are on.
    uniqueIndex('trips_one_active_per_driver_idx')
      .on(table.driverId)
      .where(sql`${table.status} IN ('accepted', 'driver_arrived', 'in_progress')`),
    // Recent requests across the city (demand heatmap, every minute).
    index('trips_requested_at_idx').on(table.requestedAt),
    // Open requests a driver may be offered; admin lists by status.
    index('trips_status_vehicle_requested_idx').on(
      table.status,
      table.vehicleType,
      table.requestedAt.desc(),
    ),
  ],
)

export const offerResponse = pgEnum('offer_response', [
  'accepted',
  'rejected',
  'expired',
  'withdrawn',
])

/**
 * Every offer of a trip to a driver, and what became of it. Source of truth for who may
 * accept a trip (only a driver with an open offer) and for acceptance-rate statistics.
 * `withdrawn` = someone else took the trip or the rider cancelled; it doesn't count
 * against the driver.
 */
export const tripOffers = pgTable(
  'trip_offers',
  {
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => users.id),
    distanceMeters: integer('distance_meters').notNull(),
    offeredAt: timestamp('offered_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** Null while open. */
    response: offerResponse('response'),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.tripId, table.driverId] }),
    index('trip_offers_driver_offered_idx').on(table.driverId, table.offeredAt),
    index('trip_offers_open_idx')
      .on(table.expiresAt)
      .where(sql`${table.response} IS NULL`),
  ],
)

/**
 * Stops between pickup and drop-off, in order (multi-stop rides). Pickup and drop-off
 * stay on `trips`; a trip without stops has no rows here.
 */
export const tripStops = pgTable(
  'trip_stops',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    /** 1, 2, 3… in the order the driver visits them. */
    position: smallint('position').notNull(),
    address: text('address').notNull(),
    point: point('point').notNull(),
    arrivedAt: timestamp('arrived_at', { withTimezone: true }),
  },
  (table) => [uniqueIndex('trip_stops_trip_position_idx').on(table.tripId, table.position)],
)

/**
 * Every status change of every trip, written in the same transaction as the change.
 * This is the audit trail for disputes and the "outbox" other services will read.
 */
export const tripEvents = pgTable(
  'trip_events',
  {
    id: uuid('id').notNull().defaultRandom(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    fromStatus: tripStatus('from_status'),
    toStatus: tripStatus('to_status').notNull(),
    actorId: uuid('actor_id').references(() => users.id),
    createdAt: createdAt(),
  },
  // Partitioned by month on created_at (migration 0020): the key must be in the primary key.
  (table) => [
    primaryKey({ columns: [table.id, table.createdAt] }),
    index('trip_events_trip_id_idx').on(table.tripId),
  ],
)

/**
 * Rider ↔ driver chat during a trip. Kept with the trip so support can look into a
 * complaint or a lost item later (each such read is in the audit log).
 */
export const tripMessages = pgTable(
  'trip_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id),
    body: varchar('body', { length: CHAT_MESSAGE_MAX }).notNull(),
    createdAt: createdAt(),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (table) => [index('trip_messages_trip_created_idx').on(table.tripId, table.createdAt)],
)

export const sosStatus = pgEnum('sos_status', SOS_STATUSES)

/** People a rider or driver wants told when they press SOS or share a trip. */
export const trustedContacts = pgTable(
  'trusted_contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 60 }).notNull(),
    phone: varchar('phone', { length: 11 }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('trusted_contacts_user_phone_idx').on(table.userId, table.phone)],
)

/**
 * A link that shows a trip live to someone without the app. Only the SHA-256 of the
 * token is stored, so a database leak doesn't hand out working links.
 */
export const tripShares = pgTable(
  'trip_shares',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [index('trip_shares_trip_idx').on(table.tripId)],
)

/** Someone in a trip pressed SOS. Support works these from the admin safety queue. */
export const sosAlerts = pgTable(
  'sos_alerts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id),
    raisedBy: uuid('raised_by')
      .notNull()
      .references(() => users.id),
    location: geometry('location', { type: 'point', mode: 'xy', srid: 4326 }),
    status: sosStatus('status').notNull().default('open'),
    createdAt: createdAt(),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    acknowledgedBy: uuid('acknowledged_by').references(() => users.id),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by').references(() => users.id),
    resolutionNote: text('resolution_note'),
  },
  (table) => [
    index('sos_alerts_status_created_idx').on(table.status, table.createdAt),
    // One open alert per person per trip: a panicked double tap doesn't make two.
    uniqueIndex('sos_alerts_one_open_idx')
      .on(table.tripId, table.raisedBy)
      .where(sql`${table.status} <> 'resolved'`),
  ],
)

export const ticketCategory = pgEnum('ticket_category', TICKET_CATEGORIES)
export const ticketStatus = pgEnum('ticket_status', TICKET_STATUSES)
export const ticketPriority = pgEnum('ticket_priority', TICKET_PRIORITIES)
export const ticketAuthor = pgEnum('ticket_author', ['user', 'support', 'system'])

/** Complaints, lost items and other help requests from riders and drivers. */
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Short number for the phone ("CH-1042"). */
    number: bigserial('number', { mode: 'number' }).notNull().unique(),
    openedBy: uuid('opened_by')
      .notNull()
      .references(() => users.id),
    tripId: uuid('trip_id').references(() => trips.id),
    category: ticketCategory('category').notNull(),
    status: ticketStatus('status').notNull().default('open'),
    priority: ticketPriority('priority').notNull().default('normal'),
    description: text('description').notNull(),
    itemDescription: varchar('item_description', { length: 200 }),
    assignedTo: uuid('assigned_to').references(() => users.id),
    firstResponseAt: timestamp('first_response_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('support_tickets_opened_by_idx').on(table.openedBy, table.createdAt),
    index('support_tickets_queue_idx').on(table.status, table.priority, table.createdAt),
    // One open lost-item report per trip and person: a second tap adds to the first.
    uniqueIndex('support_tickets_one_lost_item_idx')
      .on(table.tripId, table.openedBy)
      .where(
        sql`${table.category} = 'lost_item' AND ${table.status} NOT IN ('resolved', 'closed')`,
      ),
  ],
)

export const ticketMessages = pgTable(
  'ticket_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    author: ticketAuthor('author').notNull(),
    authorId: uuid('author_id').references(() => users.id),
    body: text('body').notNull(),
    internal: boolean('internal').notNull().default(false),
    createdAt: createdAt(),
  },
  (table) => [index('ticket_messages_ticket_idx').on(table.ticketId, table.createdAt)],
)

export const promoDiscountType = pgEnum('promo_discount_type', ['percent', 'flat'])
export const redemptionStatus = pgEnum('promo_redemption_status', [
  'reserved',
  'redeemed',
  'released',
])
export const referralStatus = pgEnum('referral_status', ['pending', 'rewarded'])

export const promos = pgTable(
  'promos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: varchar('code', { length: 20 }).notNull().unique(),
    description: text('description').notNull(),
    discountType: promoDiscountType('discount_type').notNull(),
    percentBps: integer('percent_bps'),
    /** Flat: poisha off. Percent: the cap. */
    amountPoisha: integer('amount_poisha').notNull(),
    minFarePoisha: integer('min_fare_poisha').notNull().default(0),
    vehicleTypes: vehicleType('vehicle_types')
      .array()
      .notNull()
      .default(sql`'{}'`),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    maxRedemptions: integer('max_redemptions'),
    perRiderLimit: integer('per_rider_limit').notNull().default(1),
    firstRideOnly: boolean('first_ride_only').notNull().default(false),
    active: boolean('active').notNull().default(true),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (table) => [
    check('promos_amount_positive', sql`${table.amountPoisha} > 0`),
    check(
      'promos_percent_valid',
      sql`(${table.discountType} = 'flat') OR (${table.percentBps} BETWEEN 1 AND 10000)`,
    ),
  ],
)

/** A promo held by a booked ride (reserved), used by a finished one (redeemed), or given back. */
export const promoRedemptions = pgTable(
  'promo_redemptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    promoId: uuid('promo_id')
      .notNull()
      .references(() => promos.id),
    riderId: uuid('rider_id')
      .notNull()
      .references(() => users.id),
    tripId: uuid('trip_id')
      .notNull()
      .unique()
      .references(() => trips.id),
    discountPoisha: integer('discount_poisha').notNull(),
    status: redemptionStatus('status').notNull().default('reserved'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('promo_redemptions_promo_idx').on(table.promoId, table.status),
    index('promo_redemptions_rider_idx').on(table.riderId, table.promoId),
  ],
)

/** A new rider joined with a friend's code; both get credit after the new rider's first ride. */
export const referrals = pgTable(
  'referrals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    referrerId: uuid('referrer_id')
      .notNull()
      .references(() => users.id),
    /** Each rider can be referred once. */
    refereeId: uuid('referee_id')
      .notNull()
      .unique()
      .references(() => users.id),
    status: referralStatus('status').notNull().default('pending'),
    /** False when the referrer hit their monthly limit (the new rider still gets theirs). */
    referrerRewarded: boolean('referrer_rewarded').notNull().default(false),
    rewardedAt: timestamp('rewarded_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index('referrals_referrer_idx').on(table.referrerId, table.rewardedAt),
    check('referrals_not_self', sql`${table.referrerId} <> ${table.refereeId}`),
  ],
)

export const scheduledRideStatus = pgEnum('scheduled_ride_status', SCHEDULED_RIDE_STATUSES)

/**
 * A ride booked ahead. Holds the booking as it will be sent; a delayed outbox event turns
 * it into a normal trip request shortly before the pickup time.
 */
export const scheduledRides = pgTable(
  'scheduled_rides',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    riderId: uuid('rider_id')
      .notNull()
      .references(() => users.id),
    /** The RequestTripInput to send at dispatch time. */
    request: jsonb('request').$type<Record<string, unknown>>().notNull(),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
    estimatedFarePoisha: integer('estimated_fare_poisha').notNull(),
    status: scheduledRideStatus('status').notNull().default('scheduled'),
    tripId: uuid('trip_id').references(() => trips.id),
    failureReason: text('failure_reason'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('scheduled_rides_rider_idx').on(table.riderId, table.status, table.scheduledFor),
  ],
)

export const payoutStatus = pgEnum('payout_status', PAYOUT_STATUSES)

/** A driver asks to be paid what Choloo owes them; the money moves when admin marks it paid. */
export const payoutRequests = pgTable(
  'payout_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => users.id),
    amountPoisha: integer('amount_poisha').notNull(),
    bkashNumber: varchar('bkash_number', { length: 11 }).notNull(),
    status: payoutStatus('status').notNull().default('requested'),
    reference: varchar('reference', { length: 40 }),
    note: text('note'),
    decidedBy: uuid('decided_by').references(() => users.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    check('payout_requests_amount_positive', sql`${table.amountPoisha} > 0`),
    // One open request per driver: no stacking requests against the same balance.
    uniqueIndex('payout_requests_one_open_idx')
      .on(table.driverId)
      .where(sql`${table.status} = 'requested'`),
  ],
)

/** "N rides in this window → bonus". Counted as rides complete; paid once per driver. */
export const quests = pgTable(
  'quests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    titleBn: varchar('title_bn', { length: 80 }).notNull(),
    titleEn: varchar('title_en', { length: 80 }).notNull(),
    vehicleTypes: vehicleType('vehicle_types')
      .array()
      .notNull()
      .default(sql`'{}'`),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    targetRides: integer('target_rides').notNull(),
    rewardPoisha: integer('reward_poisha').notNull(),
    active: boolean('active').notNull().default(true),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (table) => [
    check('quests_target_positive', sql`${table.targetRides} > 0`),
    check('quests_reward_positive', sql`${table.rewardPoisha} > 0`),
    index('quests_window_idx').on(table.active, table.startsAt, table.endsAt),
  ],
)

export const questProgress = pgTable(
  'quest_progress',
  {
    questId: uuid('quest_id')
      .notNull()
      .references(() => quests.id),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => users.id),
    rides: integer('rides').notNull().default(0),
    rewardedAt: timestamp('rewarded_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.questId, table.driverId] })],
)

/** One row per phone that should receive push notifications for a user. */
export const deviceTokens = pgTable(
  'device_tokens',
  {
    token: text('token').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: varchar('platform', { length: 10 }).notNull(),
    /** Language of the notification text: 'bn' or 'en'. */
    language: varchar('language', { length: 2 }).notNull().default('bn'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('device_tokens_user_id_idx').on(table.userId)],
)

/** A rider's rating of a driver after a completed trip. One per trip. */
export const ratings = pgTable(
  'ratings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    raterId: uuid('rater_id')
      .notNull()
      .references(() => users.id),
    rateeId: uuid('ratee_id')
      .notNull()
      .references(() => users.id),
    score: smallint('score').notNull(),
    comment: text('comment'),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('ratings_trip_rater_idx').on(table.tripId, table.raterId),
    index('ratings_ratee_id_idx').on(table.rateeId),
  ],
)

export const savedPlaceLabel = pgEnum('saved_place_label', SAVED_PLACE_LABELS)

export const savedPlaces = pgTable(
  'saved_places',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: savedPlaceLabel('label').notNull(),
    name: text('name'),
    address: text('address').notNull(),
    point: point('point').notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('saved_places_user_id_idx').on(table.userId)],
)

/** Every change an admin makes, kept forever: who did what, to what, and why. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').notNull().defaultRandom(),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id),
    action: auditAction('action').notNull(),
    targetType: varchar('target_type', { length: 20 }).notNull(),
    /** A UUID for most targets; a queue job or outbox event id for system actions. */
    targetId: varchar('target_id', { length: 64 }).notNull(),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  // Partitioned by month on created_at (migration 0020).
  (table) => [
    primaryKey({ columns: [table.id, table.createdAt] }),
    index('audit_log_created_at_idx').on(table.createdAt),
  ],
)

/**
 * Refresh tokens. Only a SHA-256 hash is stored. Each use replaces the token with a
 * new one in the same family; if a used token comes back, someone copied it, so the
 * whole family is revoked and the device must sign in again.
 */
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').notNull(),
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index('refresh_tokens_family_id_idx').on(table.familyId),
    index('refresh_tokens_user_id_idx').on(table.userId),
  ],
)

/**
 * Idempotency-Key records. A retried request with the same key (e.g. a ride request
 * re-sent on a weak network) gets the first response back instead of a second ride.
 */
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    key: varchar('key', { length: 100 }).notNull(),
    /** Method and route, so a key can't be replayed against a different endpoint. */
    scope: varchar('scope', { length: 120 }).notNull(),
    /** SHA-256 of the request body: the same key with a different body is refused. */
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    /** Null while the first request is still running. */
    responseStatus: smallint('response_status'),
    responseBody: jsonb('response_body'),
    createdAt: createdAt(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.key] }),
    index('idempotency_keys_expires_at_idx').on(table.expiresAt),
  ],
)

/**
 * Transactional outbox. Events are written in the same transaction as the change they
 * describe, then a relay publishes them (sockets, push, queues) and marks them done.
 * If the server stops in between, nothing is lost: the relay picks them up again.
 */
export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    /** e.g. 'trip.updated', 'trip.offered'. */
    topic: varchar('topic', { length: 60 }).notNull(),
    aggregateId: uuid('aggregate_id').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: createdAt(),
    /** Not before this time (used for retry backoff). */
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
  },
  (table) => [
    index('outbox_events_pending_idx')
      .on(table.availableAt)
      .where(sql`${table.publishedAt} IS NULL`),
  ],
)

/** One payment attempt for a trip, with any provider (cash counts as a provider). */
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id),
    payerId: uuid('payer_id')
      .notNull()
      .references(() => users.id),
    method: paymentMethod('method').notNull(),
    /** 'cash', 'bkash', 'nagad', 'sslcommerz'. */
    provider: varchar('provider', { length: 30 }).notNull(),
    /** The provider's id for this payment (bKash paymentID, SSLCommerz session). */
    providerRef: text('provider_ref'),
    /** Other provider ids needed later, e.g. for refunds (bKash trxID, SSLCommerz bank_tran_id). */
    providerMeta: jsonb('provider_meta').$type<Record<string, string>>().notNull().default({}),
    amountPoisha: integer('amount_poisha').notNull(),
    refundedPoisha: integer('refunded_poisha').notNull().default(0),
    status: paymentStatus('status').notNull().default('pending'),
    failureReason: text('failure_reason'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('payments_trip_id_idx').on(table.tripId),
    uniqueIndex('payments_provider_ref_idx')
      .on(table.provider, table.providerRef)
      .where(sql`${table.providerRef} IS NOT NULL`),
    // A trip is paid at most once: one payment that took money.
    uniqueIndex('payments_one_settled_per_trip_idx')
      .on(table.tripId)
      .where(sql`${table.status} IN ('authorized', 'captured', 'partially_refunded', 'refunded')`),
    check('payments_amount_positive', sql`${table.amountPoisha} > 0`),
    check(
      'payments_refund_within_amount',
      sql`${table.refundedPoisha} >= 0 AND ${table.refundedPoisha} <= ${table.amountPoisha}`,
    ),
  ],
)

export const refundStatus = pgEnum('refund_status', ['pending', 'succeeded', 'failed'])

/**
 * Refunds, one row per request. A row is written as `pending` before the provider is
 * asked, so a retry or a crash can never send the same refund twice unnoticed.
 */
export const paymentRefunds = pgTable(
  'payment_refunds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => payments.id),
    amountPoisha: integer('amount_poisha').notNull(),
    reason: text('reason').notNull(),
    status: refundStatus('status').notNull().default('pending'),
    providerRef: text('provider_ref'),
    failureReason: text('failure_reason'),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('payment_refunds_payment_idx').on(table.paymentId),
    check('payment_refunds_amount_positive', sql`${table.amountPoisha} > 0`),
  ],
)

/**
 * Double-entry ledger, in poisha. Rows are never updated or deleted (a trigger blocks
 * it); a correction is a new transaction. Within one `transaction_id`, debits must
 * equal credits (a deferred trigger checks this at commit).
 */
export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    transactionId: uuid('transaction_id').notNull(),
    account: ledgerAccount('account').notNull(),
    /** The rider or driver the account belongs to; null for platform accounts. */
    ownerId: uuid('owner_id').references(() => users.id),
    direction: ledgerDirection('direction').notNull(),
    amountPoisha: bigint('amount_poisha', { mode: 'number' }).notNull(),
    tripId: uuid('trip_id').references(() => trips.id),
    paymentId: uuid('payment_id').references(() => payments.id),
    memo: text('memo'),
    createdAt: createdAt(),
  },
  (table) => [
    index('ledger_entries_transaction_idx').on(table.transactionId),
    index('ledger_entries_owner_account_idx').on(table.ownerId, table.account, table.createdAt),
    check('ledger_entries_amount_positive', sql`${table.amountPoisha} > 0`),
  ],
)

/** Suspicious driver locations (fake GPS). Rows are kept as evidence; see packages/types/src/gps.ts. */
export const gpsFlags = pgTable(
  'gps_flags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.userId, { onDelete: 'cascade' }),
    kind: gpsFlagKind('kind').notNull(),
    tripId: uuid('trip_id').references(() => trips.id, { onDelete: 'set null' }),
    details: jsonb('details')
      .$type<Record<string, number | string | boolean>>()
      .notNull()
      .default({}),
    createdAt: createdAt(),
  },
  (table) => [
    index('gps_flags_driver_created_idx').on(table.driverId, table.createdAt),
    index('gps_flags_created_idx').on(table.createdAt),
  ],
)
