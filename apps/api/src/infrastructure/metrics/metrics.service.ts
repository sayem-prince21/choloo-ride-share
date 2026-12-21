import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { OnApplicationShutdown, OnApplicationBootstrap } from '@nestjs/common'
import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { NextFunction, Request, Response } from 'express'
import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client'
import type { Env } from '../../config/env.js'
import { shutdownTelemetry } from '../monitoring/telemetry-shutdown.js'

/**
 * Prometheus metrics for this process, served on their own port (METRICS_PORT, default 9464)
 * so they never go through Nginx to the internet. Prometheus scrapes every API copy and
 * worker on the private network.
 */
@Injectable()
export class MetricsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Metrics')
  readonly registry = new Registry()
  private server?: Server

  readonly httpDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'API request duration by route and status',
    labelNames: ['method', 'route', 'status_code'] as const,
    buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [this.registry],
  })

  readonly tripsRequested = new Counter({
    name: 'choloo_trips_requested_total',
    help: 'Rides booked, by vehicle type',
    labelNames: ['vehicle_type'] as const,
    registers: [this.registry],
  })

  readonly tripTransitions = new Counter({
    name: 'choloo_trip_transitions_total',
    help: 'Trip status changes, by new status (completed, cancelled, …)',
    labelNames: ['status'] as const,
    registers: [this.registry],
  })

  constructor(private readonly config: ConfigService<Env, true>) {
    collectDefaultMetrics({ register: this.registry })
  }

  onApplicationBootstrap(): void {
    const port = this.config.get('METRICS_PORT', { infer: true })
    if (port === 0) return
    this.server = createServer((req, res) => {
      if (req.method !== 'GET' || req.url !== '/metrics') {
        res.writeHead(404).end()
        return
      }
      this.registry
        .metrics()
        .then((body) => res.writeHead(200, { 'content-type': this.registry.contentType }).end(body))
        .catch((error: unknown) => {
          this.logger.error(`Collecting metrics failed: ${error}`)
          res.writeHead(500).end()
        })
    })
    // Metrics must never stop the API from starting (e.g. two copies on one dev machine).
    this.server.on('error', (error) =>
      this.logger.error(`Metrics server not started: ${error.message}`),
    )
    this.server.listen(port, '0.0.0.0', () => this.logger.log(`Metrics on :${port}/metrics`))
  }

  async onApplicationShutdown(): Promise<void> {
    const server = this.server
    if (server) {
      // Don't wait for Prometheus' keep-alive connection to time out.
      const closed = new Promise<void>((resolve) => server.close(() => resolve()))
      server.closeAllConnections()
      await closed
    }
    // Last: flush traces and error reports (see telemetry-shutdown.ts).
    await shutdownTelemetry()
  }

  /**
   * Express middleware timing every request. The route label is the route pattern
   * (/api/v1/trips/:id), never the raw URL, so ids don't explode the number of series.
   */
  httpMiddleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      const end = this.httpDuration.startTimer({ method: req.method })
      res.on('finish', () => {
        const pattern = (req.route as { path?: string } | undefined)?.path
        end({
          route: pattern ? `${req.baseUrl}${pattern}` : 'unmatched',
          status_code: String(res.statusCode),
        })
      })
      next()
    }
  }
}
