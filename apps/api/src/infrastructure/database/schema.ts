/**
 * The whole database schema in one place. `pnpm db:generate` turns changes here
 * into a SQL migration under ./drizzle — review it, then `pnpm db:migrate`.
 */
import { DRIVER_STATUSES, TRIP_STATUSES, USER_ROLES, VEHICLE_TYPES } from '@choloo/types'
import {
  geometry,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const userRole = pgEnum('user_role', USER_ROLES)
export const vehicleType = pgEnum('vehicle_type', VEHICLE_TYPES)
export const driverStatus = pgEnum('driver_status', DRIVER_STATUSES)
export const tripStatus = pgEnum('trip_status', TRIP_STATUSES)

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

/** A point stored as PostGIS geometry in WGS 84 (the GPS coordinate system). */
const point = (name: string) => geometry(name, { type: 'point', mode: 'xy', srid: 4326 })

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  phone: varchar('phone', { length: 11 }).notNull().unique(),
  name: text('name'),
  role: userRole('role').notNull().default('rider'),
  createdAt: createdAt(),
})

export const drivers = pgTable('drivers', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  vehicleType: vehicleType('vehicle_type').notNull(),
  plateNumber: text('plate_number').notNull(),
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
