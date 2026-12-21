import type { Redis } from 'ioredis'
import { poishaToTakaString, takaStringToPoisha } from '../domain/money.js'
import { ProviderError, callProvider } from './payment-provider.js'
import type {
  Checkout,
  CheckoutRequest,
  PaymentProvider,
  RefundRequest,
} from './payment-provider.js'

export interface BkashOptions {
  /** e.g. https://tokenized.sandbox.bka.sh/v1.2.0-beta (live: https://tokenized.pay.bka.sh/v1.2.0-beta) */
  baseUrl: string
  appKey: string
  appSecret: string
  username: string
  password: string
  /** Our public callback, e.g. https://api.choloo.com/api/v1/payments/bkash/callback */
  callbackUrl: string
}

export interface BkashExecution {
  completed: boolean
  trxId: string | null
  amountPoisha: number | null
  invoice: string | null
  message: string
}

interface BkashResponse {
  statusCode?: string
  statusMessage?: string
  errorCode?: string
  errorMessage?: string
  transactionStatus?: string
  trxID?: string
  amount?: string
  merchantInvoiceNumber?: string
  paymentID?: string
  bkashURL?: string
  refundTrxID?: string
}

const TOKEN_KEY = 'payments:bkash:id_token'
/** bKash tokens live one hour; renew a little before. */
const TOKEN_TTL_SECONDS = 50 * 60

/**
 * bKash Tokenized Checkout (v1.2.0-beta): grant token → create → rider pays on bKash →
 * bKash redirects to our callback → our server executes the payment. bKash does not
 * sign the callback, so nothing in it is trusted: only the server-to-server execute
 * (or status query) decides, and its amount and invoice number must match ours.
 */
export class BkashProvider implements PaymentProvider {
  readonly name = 'bkash' as const
  readonly method = 'bkash' as const

  constructor(
    private readonly options: BkashOptions,
    private readonly redis: Redis,
  ) {}

  async createCheckout(request: CheckoutRequest): Promise<Checkout> {
    const url = new URL(this.options.callbackUrl)
    url.searchParams.set('payment', request.paymentId)
    const created = await this.call('/tokenized/checkout/create', {
      mode: '0011',
      payerReference: request.payerPhone,
      callbackURL: url.toString(),
      amount: poishaToTakaString(request.amountPoisha),
      currency: 'BDT',
      intent: 'sale',
      merchantInvoiceNumber: request.paymentId,
    })
    if (!created.paymentID || !created.bkashURL) {
      throw new ProviderError(`bKash create failed: ${describe(created)}`)
    }
    return { providerRef: created.paymentID, redirectUrl: created.bkashURL }
  }

  /** Completes the payment after the rider approved it. Safe to call twice. */
  async execute(paymentId: string): Promise<BkashExecution> {
    let result = await this.call('/tokenized/checkout/execute', { paymentID: paymentId })
    // Already executed (a retry, or two copies racing): ask for the status instead.
    if (result.transactionStatus !== 'Completed') {
      result = await this.call('/tokenized/checkout/payment/status', { paymentID: paymentId })
    }
    return {
      completed: result.transactionStatus === 'Completed',
      trxId: result.trxID ?? null,
      amountPoisha: takaStringToPoisha(result.amount),
      invoice: result.merchantInvoiceNumber ?? null,
      message: describe(result),
    }
  }

  async refund(request: RefundRequest): Promise<string> {
    const trxId = request.providerMeta['trxId']
    if (!trxId) throw new ProviderError('bKash refund needs the original trxID')
    const result = await this.call('/tokenized/checkout/payment/refund', {
      paymentID: request.providerRef,
      trxID: trxId,
      amount: poishaToTakaString(request.amountPoisha),
      sku: 'ride',
      reason: request.reason.slice(0, 100),
    })
    if (result.transactionStatus !== 'Completed' || !result.refundTrxID) {
      throw new ProviderError(`bKash refund failed: ${describe(result)}`)
    }
    return result.refundTrxID
  }

  private async call(path: string, body: Record<string, string>): Promise<BkashResponse> {
    return callProvider<BkashResponse>(`${this.options.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        authorization: await this.token(),
        'x-app-key': this.options.appKey,
      },
      body: JSON.stringify(body),
    })
  }

  /** One token shared by every API copy through Redis. */
  private async token(): Promise<string> {
    const cached = await this.redis.get(TOKEN_KEY)
    if (cached) return cached
    const granted = await callProvider<{ id_token?: string } & BkashResponse>(
      `${this.options.baseUrl}/tokenized/checkout/token/grant`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          username: this.options.username,
          password: this.options.password,
        },
        body: JSON.stringify({ app_key: this.options.appKey, app_secret: this.options.appSecret }),
      },
    )
    if (!granted.id_token) throw new ProviderError(`bKash token failed: ${describe(granted)}`)
    await this.redis.set(TOKEN_KEY, granted.id_token, 'EX', TOKEN_TTL_SECONDS)
    return granted.id_token
  }
}

function describe(response: BkashResponse): string {
  return [
    response.statusCode,
    response.statusMessage,
    response.errorCode,
    response.errorMessage,
    response.transactionStatus,
  ]
    .filter(Boolean)
    .join(' / ')
}
