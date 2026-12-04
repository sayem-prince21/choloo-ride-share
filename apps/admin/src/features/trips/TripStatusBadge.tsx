import type { TripStatus } from '@choloo/types'

const STYLES: Record<TripStatus, { label: string; className: string }> = {
  requested: { label: 'Requested', className: 'bg-amber-100 text-amber-800' },
  accepted: { label: 'Accepted', className: 'bg-sky-100 text-sky-800' },
  driver_arrived: { label: 'Driver arrived', className: 'bg-sky-100 text-sky-800' },
  in_progress: { label: 'In progress', className: 'bg-indigo-100 text-indigo-800' },
  completed: { label: 'Completed', className: 'bg-emerald-100 text-emerald-800' },
  cancelled: { label: 'Cancelled', className: 'bg-slate-200 text-slate-700' },
}

export function TripStatusBadge({ status }: { status: TripStatus }) {
  const { label, className } = STYLES[status]
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>{label}</span>
  )
}
