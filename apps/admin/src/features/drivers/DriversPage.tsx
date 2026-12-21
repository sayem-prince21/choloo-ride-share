import { KYC_STATUSES } from '@choloo/types'
import type { KycStatus } from '@choloo/types'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { formatDateTime } from '../../shared/lib/format'
import { KYC_STATUS_LABELS, KYC_STATUS_STYLES, driversApi } from './api'

export function DriversPage() {
  const [status, setStatus] = useState<KycStatus | ''>('pending_review')
  const drivers = useQuery({
    queryKey: ['admin', 'drivers', status],
    queryFn: () => driversApi.list(status || undefined),
    refetchInterval: 30_000,
  })

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Drivers</h1>
          <p className="text-sm text-slate-500">Oldest waiting application first.</p>
        </div>
        <label className="text-sm text-slate-600">
          Show{' '}
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as KycStatus | '')}
            className="ml-1 rounded-lg border border-slate-300 bg-white px-3 py-2"
          >
            <option value="">All</option>
            {KYC_STATUSES.map((value) => (
              <option key={value} value={value}>
                {KYC_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
      </header>

      {drivers.isPending && <p className="text-slate-500">Loading…</p>}
      {drivers.isError && (
        <p className="text-red-600">Could not load drivers: {drivers.error.message}</p>
      )}
      {drivers.data?.length === 0 && <p className="text-slate-500">No drivers here.</p>}
      {drivers.data && drivers.data.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Phone</th>
                <th className="px-4 py-3 font-medium">Vehicle</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Sent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {drivers.data.map((driver) => (
                <tr key={driver.driverId} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link
                      to={`/drivers/${driver.driverId}`}
                      className="font-medium text-emerald-700 hover:underline"
                    >
                      {driver.name ?? 'No name yet'}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{driver.phone}</td>
                  <td className="px-4 py-3">
                    {driver.vehicleType
                      ? `${driver.vehicleType.toUpperCase()} · ${driver.plateNumber}`
                      : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${KYC_STATUS_STYLES[driver.status]}`}
                    >
                      {KYC_STATUS_LABELS[driver.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatDateTime(driver.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
