import { isValidSslcommerzSignature } from '../domain/sslcommerz-signature.js'
import { poishaToTakaString, takaStringToPoisha } from '../domain/money.js'
import { ProviderError, callProvider } from './payment-provider.js'
import type {
  Checkout,
  CheckoutRequest,
  PaymentProvider,
  RefundRequest,
} from './payment-provider.js'

export interface SslcommerzOptions {
  /** https://sandbox.sslcommerz.com or, live, https://securepay.sslcommerz.com */
  baseUrl: string
  storeId: string
  storePassword: string
  /** Our public URLs. */
  ipnUrl: string
  returnUrl: string
}

export interface SslcommerzValidation {
  valid: boolean
  tranId: string | null
  amountPoisha: number | null
  currency: string | null
  bankTranId: string | null
  status: string
}

/**
 * SSLCommerz hosted checkout for cards (and the wallets it offers). Every IPN or
 * return POST is checked twice: its `verify_sign` (MD5 with our store password), then
 * the Order Validation API, server to server. Only a VALID/VALIDATED answer whose
 * tran_id, amount and currency match ours captures the payment.
 */
export class SslcommerzProvider implements PaymentProvider {
  readonly name = 'sslcommerz' as const
  readonly method = 'card' as const

  constructor(private readonly options: SslcommerzOptions) {}

  async createCheckout(request: CheckoutRequest): Promise<Checkout> {
    const form = new URLSearchParams({
      store_id: this.options.storeId,
      store_passwd: this.options.storePassword,
      total_amount: poishaToTakaString(request.amountPoisha),
      currency: 'BDT',
      tran_id: request.paymentId,
      success_url: `${this.options.returnUrl}/success`,
      fail_url: `${this.options.returnUrl}/fail`,
      cancel_url: `${this.options.returnUrl}/cancel`,
      ipn_url: this.options.ipnUrl,
      cus_name: 'Choloo rider',
      cus_email: 'rider@choloo.app',
      cus_phone: request.payerPhone,
      cus_add1: 'Dhaka',
      cus_city: 'Dhaka',
      cus_country: 'Bangladesh',
      shipping_method: 'NO',
      product_name: 'Ride',
      product_category: 'Transport',
      product_profile: 'non-physical-goods',
    })
    const session = await callProvider<{
      status?: string
      GatewayPageURL?: string
      sessionkey?: string
      failedreason?: string
    }>(`${this.options.baseUrl}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form,
    })
    if (session.status !== 'SUCCESS' || !session.GatewayPageURL || !session.sessionkey) {
      throw new ProviderError(
        `SSLCommerz session failed: ${session.failedreason ?? session.status}`,
      )
    }
    return { providerRef: session.sessionkey, redirectUrl: session.GatewayPageURL }
  }

  isSigned(body: Record<string, unknown>): boolean {
    return isValidSslcommerzSignature(body, this.options.storePassword)
  }

  async validate(valId: string): Promise<SslcommerzValidation> {
    const url = new URL(`${this.options.baseUrl}/validator/api/validationserverAPI.php`)
    url.search = new URLSearchParams({
      val_id: valId,
      store_id: this.options.storeId,
      store_passwd: this.options.storePassword,
      v: '1',
      format: 'json',
    }).toString()
    const result = await callProvider<{
      status?: string
      tran_id?: string
      amount?: string
      currency?: string
      bank_tran_id?: string
    }>(url.toString(), { method: 'GET' })
    return {
      valid: result.status === 'VALID' || result.status === 'VALIDATED',
      tranId: result.tran_id ?? null,
      amountPoisha: takaStringToPoisha(result.amount),
      currency: result.currency ?? null,
      bankTranId: result.bank_tran_id ?? null,
      status: result.status ?? 'unknown',
    }
  }

  async refund(request: RefundRequest): Promise<string> {
    const bankTranId = request.providerMeta['bankTranId']
    if (!bankTranId) throw new ProviderError('SSLCommerz refund needs the bank_tran_id')
    const url = new URL(`${this.options.baseUrl}/validator/api/merchantTransIDvalidationAPI.php`)
    url.search = new URLSearchParams({
      bank_tran_id: bankTranId,
      refund_amount: poishaToTakaString(request.amountPoisha),
      refund_remarks: request.reason.slice(0, 100),
      refe_id: request.refundId,
      store_id: this.options.storeId,
      store_passwd: this.options.storePassword,
      v: '1',
      format: 'json',
    }).toString()
    const result = await callProvider<{
      APIConnect?: string
      status?: string
      refund_ref_id?: string
      errorReason?: string
    }>(url.toString(), { method: 'GET' })
    if (result.APIConnect !== 'DONE' || result.status !== 'success' || !result.refund_ref_id) {
      throw new ProviderError(`SSLCommerz refund failed: ${result.errorReason ?? result.status}`)
    }
    return result.refund_ref_id
  }
}
