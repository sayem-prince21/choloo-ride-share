import type { PaymentMethod } from '@choloo/types'

export interface CheckoutRequest {
  paymentId: string
  amountPoisha: number
  payerPhone: string
}

export interface Checkout {
  /** The provider's id for this payment, saved on our payment row. */
  providerRef: string
  /** Where the rider pays. */
  redirectUrl: string
}

export interface RefundRequest {
  refundId: string
  amountPoisha: number
  reason: string
  providerRef: string
  providerMeta: Record<string, string>
}

/**
 * An online payment provider. Confirmation is provider-specific (bKash: our server
 * executes the payment; SSLCommerz: signed IPN + validation API), so it lives on each
 * provider class; what the payments service needs from all of them is here.
 */
export interface PaymentProvider {
  readonly name: 'bkash' | 'sslcommerz'
  readonly method: Exclude<PaymentMethod, 'cash'>
  createCheckout(request: CheckoutRequest): Promise<Checkout>
  /** Returns the provider's refund reference. Throws when the provider refuses. */
  refund(request: RefundRequest): Promise<string>
}

/** A provider answered something we can't use. The message is safe to log. */
export class ProviderError extends Error {}

export async function callProvider<T>(
  url: string,
  init: RequestInit,
  timeoutMs = 15_000,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  } catch (error) {
    throw new ProviderError(
      `Provider unreachable: ${error instanceof Error ? error.message : error}`,
    )
  }
  const text = await response.text()
  if (!response.ok)
    throw new ProviderError(`Provider answered ${response.status}: ${text.slice(0, 200)}`)
  try {
    return JSON.parse(text) as T
  } catch {
    throw new ProviderError(`Provider sent non-JSON: ${text.slice(0, 200)}`)
  }
}
