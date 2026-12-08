import type { FareBreakdown } from '@choloo/types'
import { formatRiderTaka } from './fare'
import { useRiderI18n } from './i18n'

export function FareBreakdownCard({ fare }: { fare: FareBreakdown }) {
  const { language, t } = useRiderI18n()
  const rows: Array<{ label: string; amount: number }> = [
    { label: t('fare.base'), amount: fare.baseFare },
    { label: t('fare.distance'), amount: fare.distanceFare },
    { label: t('fare.time'), amount: fare.timeFare },
    ...(fare.surge > 0 ? [{ label: t('fare.surge'), amount: fare.surge }] : []),
    ...(fare.minimumFareAdjustment > 0
      ? [{ label: t('fare.minimum'), amount: fare.minimumFareAdjustment }]
      : []),
    ...(fare.rounding !== 0 ? [{ label: t('fare.rounding'), amount: fare.rounding }] : []),
  ]

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center justify-between text-slate-600">
          <span>{row.label}</span>
          <span className="font-mono tabular-nums text-slate-800">
            {formatRiderTaka(row.amount, language)}
          </span>
        </div>
      ))}
      <div className="flex items-center justify-between border-t border-slate-200 pt-2 font-semibold text-slate-900">
        <span>{t('fare.total')}</span>
        <span className="font-mono tabular-nums">{formatRiderTaka(fare.total, language)}</span>
      </div>
    </div>
  )
}
