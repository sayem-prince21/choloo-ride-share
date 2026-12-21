import { createHash } from 'node:crypto'
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnprocessableEntityException,
  UseInterceptors,
} from '@nestjs/common'
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common'
import { HTTP_CODE_METADATA } from '@nestjs/common/constants.js'
import { and, eq, lt } from 'drizzle-orm'
import type { Request, Response } from 'express'
import { from, lastValueFrom } from 'rxjs'
import type { Observable } from 'rxjs'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { idempotencyKeys } from '../../infrastructure/database/schema.js'
import type { AuthenticatedRequest } from '../../modules/auth/auth.types.js'

const KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/
const KEEP_FOR_MS = 24 * 3600 * 1000

/**
 * Makes a POST safe to retry. The client sends `Idempotency-Key: <random id>`; a
 * retry with the same key (after a timeout on a weak network, or a double tap) gets
 * the first response back instead of doing the work twice.
 *
 * - Same key, different body or endpoint → 422 (a client bug, not a retry).
 * - Same key while the first request is still running → 409; retry a moment later.
 * - A server error (5xx) is not remembered, so the retry runs again.
 * Keys are per user and kept for 24 hours. Without the header the request runs as usual.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return from(this.handle(context, next))
  }

  private async handle(context: ExecutionContext, next: CallHandler): Promise<unknown> {
    const http = context.switchToHttp()
    const request = http.getRequest<AuthenticatedRequest & Request>()
    const response = http.getResponse<Response>()
    const key = request.headers['idempotency-key']
    if (key === undefined) return lastValueFrom(next.handle())
    if (typeof key !== 'string' || !KEY_PATTERN.test(key)) {
      throw new BadRequestException('Idempotency-Key must be 8–100 letters, digits, - or _')
    }

    const userId = request.user.id
    const scope = `${request.method} ${request.route?.path ?? request.path}`.slice(0, 120)
    const requestHash = createHash('sha256')
      .update(JSON.stringify(request.body ?? {}))
      .digest('hex')

    const claimed = await this.claim(userId, key, scope, requestHash)
    if (!claimed) return this.replay(userId, key, scope, requestHash, response)

    const successStatus =
      (Reflect.getMetadata(HTTP_CODE_METADATA, context.getHandler()) as number | undefined) ??
      (request.method === 'POST' ? HttpStatus.CREATED : HttpStatus.OK)
    try {
      const body = await lastValueFrom(next.handle())
      await this.remember(userId, key, successStatus, body ?? null)
      return body
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500) {
        await this.remember(userId, key, error.getStatus(), error.getResponse())
      } else {
        await this.forget(userId, key)
      }
      throw error
    }
  }

  /** True when this request is the first with this key. */
  private async claim(userId: string, key: string, scope: string, requestHash: string) {
    // A key that has expired may be used again.
    await this.db
      .delete(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.userId, userId),
          eq(idempotencyKeys.key, key),
          lt(idempotencyKeys.expiresAt, new Date()),
        ),
      )
    const inserted = await this.db
      .insert(idempotencyKeys)
      .values({ userId, key, scope, requestHash, expiresAt: new Date(Date.now() + KEEP_FOR_MS) })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key })
    return inserted.length > 0
  }

  private async replay(
    userId: string,
    key: string,
    scope: string,
    requestHash: string,
    response: Response,
  ): Promise<unknown> {
    const [first] = await this.db
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)))
      .limit(1)
    if (!first) throw new ConflictException('Please retry the request')
    if (first.scope !== scope || first.requestHash !== requestHash) {
      throw new UnprocessableEntityException(
        'This Idempotency-Key was already used for a different request',
      )
    }
    if (first.responseStatus === null) {
      throw new ConflictException('The same request is still being processed; retry shortly')
    }
    response.setHeader('Idempotent-Replayed', 'true')
    if (first.responseStatus >= 400) {
      throw new HttpException(first.responseBody as Record<string, unknown>, first.responseStatus)
    }
    return first.responseBody
  }

  private async remember(userId: string, key: string, status: number, body: unknown) {
    await this.db
      .update(idempotencyKeys)
      .set({ responseStatus: status, responseBody: body })
      .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)))
  }

  private async forget(userId: string, key: string) {
    await this.db
      .delete(idempotencyKeys)
      .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)))
  }
}

/** Apply to a POST handler that must not run twice for one user action. */
export const Idempotent = () => UseInterceptors(IdempotencyInterceptor)
