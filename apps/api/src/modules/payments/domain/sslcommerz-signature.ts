import { createHash, timingSafeEqual } from 'node:crypto'

const md5 = (text: string) => createHash('md5').update(text, 'utf8').digest('hex')

/**
 * Checks the `verify_sign` that SSLCommerz puts on every IPN and redirect POST.
 *
 * Their algorithm: take the fields listed in `verify_key`, add `store_passwd` =
 * md5(store password), sort by field name, join as `key=value&…`, and md5 that.
 * A request that fails this check did not come from SSLCommerz (or was altered).
 * It is only the first check: the payment is then confirmed with their validation API.
 */
export function isValidSslcommerzSignature(
  body: Record<string, unknown>,
  storePassword: string,
): boolean {
  const verifySign = body['verify_sign']
  const verifyKey = body['verify_key']
  if (typeof verifySign !== 'string' || typeof verifyKey !== 'string' || !verifyKey) return false

  const fields: Record<string, string> = {}
  for (const key of verifyKey.split(',')) {
    const value = body[key]
    fields[key] = value === undefined || value === null ? '' : String(value)
  }
  fields['store_passwd'] = md5(storePassword)
  const signed = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join('&')

  const expected = Buffer.from(md5(signed))
  const given = Buffer.from(verifySign.toLowerCase())
  return expected.length === given.length && timingSafeEqual(expected, given)
}

/** Builds a valid signature (used by tests and the local fake gateway). */
export function signLikeSslcommerz(
  body: Record<string, string>,
  storePassword: string,
): Record<string, string> {
  const keys = Object.keys(body).filter((key) => key !== 'verify_sign' && key !== 'verify_key')
  const fields: Record<string, string> = {
    ...Object.fromEntries(keys.map((k) => [k, body[k] ?? ''])),
  }
  fields['store_passwd'] = md5(storePassword)
  const signed = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join('&')
  return { ...body, verify_key: keys.join(','), verify_sign: md5(signed) }
}
