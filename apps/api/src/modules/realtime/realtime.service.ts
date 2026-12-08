import { Inject, Injectable, Logger } from '@nestjs/common'
import type { OnApplicationShutdown } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { createAdapter } from '@socket.io/redis-adapter'
import { Redis } from 'ioredis'
import { Server } from 'socket.io'
import type { Server as HttpServer } from 'node:http'
import type { Env } from '../../config/env.js'
import { REDIS } from '../../infrastructure/redis/redis.module.js'
import type { JwtPayload } from '../auth/auth.types.js'

/** Rooms: one per user, one per trip. A user's devices all join their user room. */
export const rooms = {
  user: (userId: string) => `user:${userId}`,
  trip: (tripId: string) => `trip:${tripId}`,
}

/**
 * Pushes live events to apps over Socket.IO. Sockets must present the same JWT as
 * the REST API. The Redis adapter lets several API instances share rooms.
 * Emits are no-ops until `attach` runs (e.g. in unit tests).
 */
@Injectable()
export class RealtimeService implements OnApplicationShutdown {
  private readonly logger = new Logger(RealtimeService.name)
  private io: Server | null = null
  private subscriber: Redis | null = null

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  attach(httpServer: HttpServer): void {
    let adapter: ReturnType<typeof createAdapter> | undefined
    if (typeof this.redis.duplicate === 'function') {
      try {
        const sub = this.redis.duplicate()
        if (typeof (sub as unknown as { status?: string }).status === 'string') {
          this.subscriber = sub
          adapter = createAdapter(this.redis, this.subscriber)
        }
      } catch {
        console.warn('[AI Studio] Realtime Redis adapter disabled — using in-memory adapter')
      }
    }
    this.io = new Server(httpServer, {
      path: '/realtime',
      cors: { origin: this.config.get('CORS_ORIGINS', { infer: true }) },
      ...(adapter ? { adapter } : {}),
    })

    this.io.use(async (socket, next) => {
      const token = socket.handshake.auth['token']
      if (typeof token !== 'string') return next(new Error('Missing access token'))
      try {
        const payload = await this.jwt.verifyAsync<JwtPayload>(token)
        socket.data['userId'] = payload.sub
        next()
      } catch {
        next(new Error('Invalid or expired access token'))
      }
    })

    this.io.on('connection', (socket) => {
      const userId = socket.data['userId'] as string
      void socket.join(rooms.user(userId))
      this.logger.debug(`socket connected for user ${userId}`)
    })
  }

  toUser(userId: string, event: string, payload: unknown): void {
    this.io?.to(rooms.user(userId)).emit(event, payload)
  }

  /** Emit to several users at once (e.g. all drivers who were offered a trip). */
  toUsers(userIds: readonly string[], event: string, payload: unknown): void {
    if (userIds.length === 0) return
    this.io?.to(userIds.map(rooms.user)).emit(event, payload)
  }

  async onApplicationShutdown(): Promise<void> {
    await this.io?.close()
    this.subscriber?.disconnect()
  }
}
