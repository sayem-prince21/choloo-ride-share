/**
 * The whole database schema in one place. `npm run db:generate` turns changes here
 * into a SQL migration under ./drizzle — review it, then `npm run db:migrate`.
 */
import type { FareBreakdown } from '@choloo/types'
import {
  ADMIN_ROLES,
  AUDIT_ACTIONS,
  DRIVER_STATUSES,
  SAVED_PLACE_LABELS,
  TRIP_STATUSES,
  USER_ROLES,
  VEHICLE_TYPES,
} from '@choloo/types'
import { sql } from 'drizzle-orm'
import {
  check,
  geometry,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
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
export const vehicleType = pgEnum('vehicle_type', VEHICLE_TYPES)
export const driverStatus = pgEnum('driver_status', DRIVER_STATUSES)
export const tripStatus = pgEnum('trip_status', TRIP_STATUSES)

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
    createdAt: createdAt(),
  },
  (table) => [
    check(
      'users_admin_role_only_for_admins',
      sql`(${table.role} = 'admin') = (${table.adminRole} IS NOT NULL)`,
    ),
  ],
)

export const drivers = pgTable('drivers', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  vehicleType: vehicleType('vehicle_type').notNull(),
  plateNumber: text('plate_number').notNull(),
  vehicleModel: text('vehicle_model'),
  vehicleColor: text('vehicle_color'),
  photoUrl: text('photo_url'),
  licenseNumber: text('license_number').notNull(),
  /** BRTA ride-sharing enlistment certificate number. */
  brtaCertificateNumber: text('brta_certificate_number'),
  status: driverStatus('status').notNull().default('offline'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  createdAt: createdAt(),
})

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
    /** Null only for trips created before breakdowns were stored. */
    fareBreakdown: jsonb('fare_breakdown').$type<FareBreakdown>(),
    distanceMeters: integer('distance_meters').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  },
  (table) => [
    index('trips_rider_id_idx').on(table.riderId),
    index('trips_driver_id_idx').on(table.driverId),
    index('trips_status_idx').on(table.status),
  ],
)

/**
 * Every status change of every trip, written in the same transaction as the change.
 * This is the audit trail for disputes and the "outbox" other services will read.
 */
export const tripEvents = pgTable(
  'trip_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    fromStatus: tripStatus('from_status'),
    toStatus: tripStatus('to_status').notNull(),
    actorId: uuid('actor_id').references(() => users.id),
    createdAt: createdAt(),
  },
  (table) => [index('trip_events_trip_id_idx').on(table.tripId)],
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
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id),
    action: auditAction('action').notNull(),
    targetType: varchar('target_type', { length: 20 }).notNull(),
    targetId: uuid('target_id').notNull(),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (table) => [index('audit_log_created_at_idx').on(table.createdAt)],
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
