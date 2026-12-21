import type { PaymentOutcome } from './payments.service.js'

const TEXT: Record<PaymentOutcome, { bn: string; en: string; color: string }> = {
  paid: { bn: 'পেমেন্ট সফল হয়েছে', en: 'Payment successful', color: '#047857' },
  failed: { bn: 'পেমেন্ট হয়নি', en: 'Payment failed', color: '#b91c1c' },
  cancelled: { bn: 'পেমেন্ট বাতিল করা হয়েছে', en: 'Payment cancelled', color: '#475569' },
}

/**
 * The small page the rider's browser lands on after bKash or SSLCommerz. It sends the
 * rider back to the app (meta refresh: the API's CSP blocks inline scripts); the app
 * also learns the result live over the socket.
 */
export function resultPage(outcome: PaymentOutcome, appReturnUrl: string): string {
  const text = TEXT[outcome]
  const back = `${appReturnUrl}?status=${outcome}`
  return `<!doctype html><html lang="bn"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="1;url=${back}">
<title>${text.en}</title>
<style>body{font-family:system-ui,sans-serif;display:flex;min-height:90vh;align-items:center;justify-content:center;text-align:center;color:#0f172a}
h1{color:${text.color};font-size:22px}a{display:inline-block;margin-top:16px;padding:12px 20px;background:#059669;color:#fff;border-radius:10px;text-decoration:none}</style>
</head><body><main><h1>${text.bn}</h1><p>${text.en}</p><a href="${back}">অ্যাপে ফিরে যান · Back to the app</a></main></body></html>`
}
