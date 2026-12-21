/**
 * SMS to trusted contacts. They may not have the app or a smartphone, so the text
 * is short, Bangla first with a little English, and has the link and 999.
 */
export function shareSms(name: string, url: string): string {
  return `চলো: ${name} তাঁর রাইড আপনার সাথে শেয়ার করেছেন। লাইভ দেখুন / Live ride: ${url}`
}

export function sosSms(name: string, url: string): string {
  return `জরুরি - চলো SOS: ${name} সাহায্য চেয়েছেন। লাইভ লোকেশন: ${url} প্রয়োজনে ৯৯৯-এ কল করুন। / ${name} pressed SOS.`
}

/** A name for SMS: the account name, or the last 3 digits of the phone if no name is set. */
export function displayName(name: string | null, phone: string): string {
  return name?.trim() || `01•••••••${phone.slice(-3)}`
}
