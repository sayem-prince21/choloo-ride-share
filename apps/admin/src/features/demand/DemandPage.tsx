import type { Heatmap } from '@choloo/types'
import { useQuery } from '@tanstack/react-query'
import { http } from '../../shared/api/http'
import { formatDateTime } from '../../shared/lib/format'

const LEVELS = { 1: 'Some demand', 2: 'Busy', 3: 'Very busy' } as const
const LEVEL_STYLES = {
  1: 'bg-yellow-100 text-yellow-800',
  2: 'bg-orange-100 text-orange-800',
  3: 'bg-red-100 text-red-800',
} as const

/** Where riders are asking for rides now compared with free drivers (same data drivers see). */
export function DemandPage() {
  const heatmap = useQuery({
    queryKey: ['admin', 'heatmap'],
    queryFn: () => http<Heatmap>('/admin/heatmap'),
    refetchInterval: 60_000,
  })
  const cells = [...(heatmap.data?.cells ?? [])].sort(
    (a, b) => b.level - a.level || b.requests - a.requests,
  )

  return (
    <section className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Demand now</h1>
        {heatmap.data && (
          <p className="text-sm text-slate-500">
            Requests in the last {heatmap.data.windowMinutes} minutes per ~{heatmap.data.cellMeters}{' '}
            m area, compared with free drivers there. Updated{' '}
            {formatDateTime(heatmap.data.generatedAt)}.
          </p>
        )}
      </header>
      {heatmap.isError && <p className="text-sm text-red-600">{heatmap.error.message}</p>}
      {heatmap.data && cells.length === 0 && (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          No busy areas right now.
        </p>
      )}
      {cells.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Area</th>
                <th className="px-4 py-3 font-medium">Level</th>
                <th className="px-4 py-3 font-medium">Requests</th>
                <th className="px-4 py-3 font-medium">Free drivers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cells.map((cell) => (
                <tr key={`${cell.lat},${cell.lng}`}>
                  <td className="px-4 py-3">
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${cell.lat},${cell.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-700 underline"
                    >
                      {cell.lat.toFixed(3)}, {cell.lng.toFixed(3)}
                    </a>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${LEVEL_STYLES[cell.level]}`}
                    >
                      {LEVELS[cell.level]}
                    </span>
                  </td>
                  <td className="px-4 py-3">{cell.requests}</td>
                  <td className="px-4 py-3">{cell.drivers}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
