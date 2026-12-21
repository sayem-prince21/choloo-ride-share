import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { Place, PlaceSearchQuery, SavedPlace, SavedPlaceInput } from '@choloo/types'
import { and, asc, eq } from 'drizzle-orm'
import { Redis } from 'ioredis'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { savedPlaces } from '../../infrastructure/database/schema.js'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import { ConfigService } from '@nestjs/config'
import type { Env } from '../../config/env.js'
import { BreakerRegistry } from '../../infrastructure/resilience/breaker-registry.js'
import { failover } from '../../infrastructure/resilience/failover.js'
import { PLACES_PROVIDERS } from './places-provider.js'
import type { PlacesProvider } from './places-provider.js'

const SEARCH_CACHE_SECONDS = 24 * 3600
/** Answers from a backup are cached briefly, so the better provider is used once it's back. */
const BACKUP_CACHE_SECONDS = 10 * 60
const MAX_OTHER_PLACES = 10

type SavedPlaceRow = typeof savedPlaces.$inferSelect

@Injectable()
export class PlacesService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(PLACES_PROVIDERS) private readonly providers: PlacesProvider[],
    private readonly breakers: BreakerRegistry,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Address search. The provider is paid per request, so identical searches are
   * cached; the bias point is rounded to ~1 km so nearby riders share cache entries.
   */
  async search({ q, lat, lng }: PlaceSearchQuery): Promise<Place[]> {
    const near = lat !== undefined && lng !== undefined ? { lat, lng } : undefined
    const bias = near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : 'dhaka'
    const key = `places:search:${bias}:${q.toLowerCase()}`

    const cached = await this.redis.get(key)
    if (cached) return JSON.parse(cached) as Place[]

    const breakerOptions = {
      failureThreshold: this.config.get('BREAKER_FAILURE_THRESHOLD', { infer: true }),
      openMs: this.config.get('BREAKER_OPEN_SECONDS', { infer: true }) * 1000,
    }
    const last = this.providers.length - 1
    // Failover: a provider that errors (or whose circuit is open) hands over to the next.
    const { value: results, provider } = await failover(
      this.providers.map((p, i) => ({
        name: p.name,
        breaker: i === last ? undefined : this.breakers.get(`places:${p.name}`, breakerOptions),
        run: () => p.search(q, { near }),
      })),
    )
    if (results.length > 0) {
      const primary = provider === this.providers[0]?.name
      await this.redis.set(
        key,
        JSON.stringify(results),
        'EX',
        primary ? SEARCH_CACHE_SECONDS : BACKUP_CACHE_SECONDS,
      )
    }
    return results
  }

  async listSaved(userId: string): Promise<SavedPlace[]> {
    const rows = await this.db
      .select()
      .from(savedPlaces)
      .where(eq(savedPlaces.userId, userId))
      .orderBy(asc(savedPlaces.createdAt))
    return rows.map(toSavedPlace)
  }

  /** Home and work exist once each: saving again replaces the old one. */
  async save(userId: string, input: SavedPlaceInput): Promise<SavedPlace> {
    const values = {
      userId,
      label: input.label,
      name: input.name ?? null,
      address: input.place.address,
      point: { x: input.place.lng, y: input.place.lat },
    }

    const row = await this.db.transaction(async (tx) => {
      if (input.label === 'other') {
        const others = await tx
          .select({ id: savedPlaces.id })
          .from(savedPlaces)
          .where(and(eq(savedPlaces.userId, userId), eq(savedPlaces.label, 'other')))
        if (others.length >= MAX_OTHER_PLACES) {
          throw new ConflictException(`You can save at most ${MAX_OTHER_PLACES} other places`)
        }
      } else {
        await tx
          .delete(savedPlaces)
          .where(and(eq(savedPlaces.userId, userId), eq(savedPlaces.label, input.label)))
      }
      const [created] = await tx.insert(savedPlaces).values(values).returning()
      if (!created) throw new Error('Insert returned no saved place')
      return created
    })
    return toSavedPlace(row)
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.db
      .delete(savedPlaces)
      .where(and(eq(savedPlaces.id, id), eq(savedPlaces.userId, userId)))
      .returning({ id: savedPlaces.id })
    if (deleted.length === 0) throw new NotFoundException('Saved place not found')
  }
}

function toSavedPlace(row: SavedPlaceRow): SavedPlace {
  return {
    id: row.id,
    label: row.label,
    name: row.name,
    place: { address: row.address, lat: row.point.y, lng: row.point.x },
  }
}
