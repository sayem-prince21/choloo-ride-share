import { BadRequestException, Injectable } from '@nestjs/common'
import type { PipeTransform } from '@nestjs/common'
import type { ZodType } from 'zod'

/**
 * Validates a request body (or param/query) against a zod schema from @choloo/types,
 * so the API and the apps check input with exactly the same rules.
 *
 * Usage: `@Body(new ZodValidationPipe(RequestTripSchema)) input: RequestTripInput`
 */
@Injectable()
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value)
    if (!result.success) {
      throw new BadRequestException({
        message: 'Validation failed',
        errors: result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      })
    }
    return result.data
  }
}
