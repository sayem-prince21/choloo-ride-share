import type { TripStatus } from '@choloo/types'

export interface SharedTripView {
  status: TripStatus
  sharedBy: string
  pickup: string
  dropoff: string
  driverName: string | null
  vehicle: string | null
  plate: string | null
  driverPosition: { lat: number; lng: number } | null
  updatedAt: Date
}

const STATUS: Record<TripStatus, { bn: string; en: string }> = {
  requested: { bn: 'চালক খোঁজা হচ্ছে', en: 'Finding a driver' },
  accepted: { bn: 'চালক পিকআপে আসছেন', en: 'Driver on the way to pickup' },
  driver_arrived: { bn: 'চালক পিকআপে পৌঁছেছেন', en: 'Driver at pickup' },
  in_progress: { bn: 'যাত্রা চলছে', en: 'Ride in progress' },
  completed: { bn: 'যাত্রা শেষ হয়েছে', en: 'Ride finished' },
  cancelled: { bn: 'রাইড বাতিল হয়েছে', en: 'Ride cancelled' },
}

/** Refresh rate of the page while the ride is on. No JavaScript: works on any phone browser. */
const REFRESH_SECONDS = 15

function escape(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

const STYLE = `body{font-family:system-ui,'Noto Sans Bengali',sans-serif;margin:0;color:#0f172a;background:#f8fafc}
main{max-width:480px;margin:0 auto;padding:20px}h1{font-size:22px;margin:4px 0 2px}.en{color:#64748b;font-size:14px}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:14px;margin-top:14px}
.label{color:#64748b;font-size:13px}.plate{font-size:20px;font-weight:700;letter-spacing:1px}
a.btn{display:block;text-align:center;margin-top:14px;padding:12px;border-radius:10px;background:#059669;color:#fff;text-decoration:none;font-weight:600}
a.sos{background:#b91c1c}.foot{color:#94a3b8;font-size:12px;margin-top:16px}`

function page(title: string, body: string, refresh: boolean): string {
  return `<!doctype html><html lang="bn"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
${refresh ? `<meta http-equiv="refresh" content="${REFRESH_SECONDS}">` : ''}
<title>${escape(title)}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`
}

/** The live page trusted contacts open from the SMS link. Shows no phone numbers. */
export function sharedTripPage(view: SharedTripView): string {
  const status = STATUS[view.status]
  const live = !['completed', 'cancelled'].includes(view.status)
  const time = view.updatedAt.toLocaleTimeString('bn-BD', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Dhaka',
  })
  const where = view.driverPosition
    ? `<a class="btn" href="https://www.google.com/maps/search/?api=1&query=${view.driverPosition.lat},${view.driverPosition.lng}">ম্যাপে এখনকার অবস্থান দেখুন · See on map</a>`
    : ''
  const driver = view.driverName
    ? `<div class="card"><div class="label">চালক · Driver</div><div>${escape(view.driverName)}</div>
${view.vehicle ? `<div>${escape(view.vehicle)}</div>` : ''}
${view.plate ? `<div class="label" style="margin-top:8px">নম্বরপ্লেট · Plate</div><div class="plate">${escape(view.plate)}</div>` : ''}</div>`
    : ''
  return page(
    `${status.en} · Choloo`,
    `<div class="label">${escape(view.sharedBy)}-এর রাইড · Shared ride</div>
<h1>${status.bn}</h1><div class="en">${status.en}</div>
<div class="card"><div class="label">পিকআপ · From</div><div>${escape(view.pickup)}</div>
<div class="label" style="margin-top:8px">গন্তব্য · To</div><div>${escape(view.dropoff)}</div></div>
${driver}${live ? where : ''}
${live ? `<a class="btn sos" href="tel:999">জরুরি হলে ৯৯৯-এ কল করুন · Call 999</a>` : ''}
<div class="foot">${live ? `প্রতি ${REFRESH_SECONDS} সেকেন্ডে আপডেট হয় · Updates every ${REFRESH_SECONDS}s · ` : ''}${time}</div>`,
    live,
  )
}

export function expiredSharePage(): string {
  return page(
    'Link expired · Choloo',
    `<h1>এই লিংকের মেয়াদ শেষ</h1><div class="en">This ride link has expired or was turned off.</div>`,
    false,
  )
}
