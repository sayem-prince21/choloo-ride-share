import { VEHICLE_TYPES } from '@choloo/types'
import type { VehicleType } from '@choloo/types'
import { estimateFareBreakdown, formatRiderTaka } from './fare'
import { useRiderI18n } from './i18n'

interface VehiclePickerProps {
  value: VehicleType
  onChange: (vehicleType: VehicleType) => void
  distanceMeters?: number
}

function VehicleIcon({ type }: { type: VehicleType }) {
  if (type === 'bike') {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
        <circle cx="5.5" cy="17" r="3" />
        <circle cx="18.5" cy="17" r="3" />
        <path
          d="M5.5 17L9 10h4l2 4h3.5M12 10l-1.5-3H8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (type === 'cng') {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
        <path
          d="M4 15V9a4 4 0 0 1 4-4h6l4 5v5H4Z"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="7" cy="17.5" r="2" />
        <circle cx="16.5" cy="17.5" r="2" />
      </svg>
    )
  }
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <path
        d="M3 13l2-5a2 2 0 0 1 1.9-1.3h10.2A2 2 0 0 1 19 8l2 5v4a1 1 0 0 1-1 1h-1a2 2 0 0 1-4 0H9a2 2 0 0 1-4 0H4a1 1 0 0 1-1-1v-4Z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M5 13h14" />
    </svg>
  )
}

export function VehiclePicker({ value, onChange, distanceMeters }: VehiclePickerProps) {
  const { language, t } = useRiderI18n()

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-slate-500">{t('trip.selectVehicle')}</p>
      <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label={t('trip.selectVehicle')}>
        {VEHICLE_TYPES.map((vehicleType) => {
          const selected = vehicleType === value
          const estimated = distanceMeters
            ? formatRiderTaka(estimateFareBreakdown(vehicleType, distanceMeters).total, language)
            : null

          return (
            <button
              key={vehicleType}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(vehicleType)}
              className={`flex min-h-[92px] flex-col items-start justify-between rounded-xl border p-3 text-left transition-all duration-150 active:scale-[0.98] ${
                selected
                  ? 'border-emerald-600 bg-emerald-50/70 text-slate-900 ring-1 ring-emerald-600/20'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50/60'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className={selected ? 'text-emerald-700' : 'text-slate-600'}>
                  <VehicleIcon type={vehicleType} />
                </span>
                <span className="text-[11px] text-slate-500">{t(`vehicle.${vehicleType}.eta`)}</span>
              </div>
              <div className="mt-2 w-full space-y-0.5">
                <div className="flex items-baseline justify-between gap-1">
                  <span className="text-sm font-semibold whitespace-nowrap">
                    {t(`vehicle.${vehicleType}`)}
                  </span>
                  {estimated && (
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                      {estimated}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">{t(`vehicle.${vehicleType}.cap`)}</p>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
