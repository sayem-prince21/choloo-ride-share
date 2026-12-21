import { Catch, HttpException } from '@nestjs/common'
import type { ArgumentsHost } from '@nestjs/common'
import { BaseExceptionFilter } from '@nestjs/core'
import type { Request } from 'express'
import { reportError } from './report-error.js'

/**
 * Reports unexpected errors (anything that isn't an HttpException, or a plain 500) to Sentry,
 * then lets Nest answer as usual. Not reported: 4xx (the client's mistake) and the 503s we
 * send on purpose while a provider is down (the breaker state and logs cover those).
 */
@Catch()
export class SentryExceptionFilter extends BaseExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost): void {
    const status = exception instanceof HttpException ? exception.getStatus() : 500
    const unexpected = status === 500
    if (unexpected && host.getType() === 'http') {
      const req = host.switchToHttp().getRequest<Request>()
      const route = (req.route as { path?: string } | undefined)?.path
      reportError(exception, {
        method: req.method,
        route: route ? `${req.baseUrl}${route}` : 'unmatched',
        status,
      })
    } else if (unexpected) {
      reportError(exception, { context: host.getType() })
    }
    super.catch(exception, host)
  }
}
