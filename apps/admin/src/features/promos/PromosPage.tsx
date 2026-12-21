import { VEHICLE_TYPES } from '@choloo/types'
import type { CreatePromoInput, Promo, VehicleType } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { formatDateTime, formatTaka, parseTaka } from '../../shared/lib/format'
import { useCan } from '../auth/useAdmin'
import { createPromo, deactivatePromo, grantCredit, listPromos } from './api'

const PROMOS_KEY = ['admin', 'promos']
const input = 'rounded-lg border border-slate-300 px-3 py-1.5 text-sm'

/** Promo codes (the platform pays the discount; drivers earn the full fare) and goodwill credit. */
export function PromosPage() {
  const canGrant = useCan('credit.grant')
  const promos = useQuery({ queryKey: PROMOS_KEY, queryFn: listPromos })

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Promos & credit</h1>
        <p className="text-sm text-slate-500">
          Choloo pays every discount; drivers always earn from the full fare. Credit can only pay
          for rides.
        </p>
      </header>
      <NewPromoForm />
      {promos.isPending ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : promos.isError ? (
        <p className="text-sm text-red-600">{promos.error.message}</p>
      ) : (
        <PromoTable promos={promos.data} />
      )}
      {canGrant && <GrantCreditForm />}
    </section>
  )
}

function PromoTable({ promos }: { promos: Promo[] }) {
  const queryClient = useQueryClient()
  const off = useMutation({
    mutationFn: deactivatePromo,
    onSettled: () => queryClient.invalidateQueries({ queryKey: PROMOS_KEY }),
  })
  if (promos.length === 0) {
    return (
      <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
        No promos yet.
      </p>
    )
  }
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-slate-500">
          <tr>
            <th className="px-4 py-3 font-medium">Code</th>
            <th className="px-4 py-3 font-medium">Discount</th>
            <th className="px-4 py-3 font-medium">Runs</th>
            <th className="px-4 py-3 font-medium">Used</th>
            <th className="px-4 py-3 font-medium">Cost so far</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {promos.map((promo) => (
            <tr key={promo.id} className={promo.active ? '' : 'text-slate-400'}>
              <td className="px-4 py-3">
                <span className="font-mono font-semibold">{promo.code}</span>
                <p className="text-xs text-slate-500">{promo.description}</p>
              </td>
              <td className="px-4 py-3">
                {promo.discountType === 'percent'
                  ? `${(promo.percentBps ?? 0) / 100}% up to ${formatTaka(promo.amountPoisha)}`
                  : formatTaka(promo.amountPoisha)}
                {promo.minFarePoisha > 0 && (
                  <p className="text-xs">min fare {formatTaka(promo.minFarePoisha)}</p>
                )}
                <p className="text-xs">
                  {promo.vehicleTypes.length ? promo.vehicleTypes.join(', ') : 'all vehicles'}
                  {promo.firstRideOnly && ' · first ride only'}
                </p>
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-xs">
                {formatDateTime(promo.startsAt)}
                <br />→ {formatDateTime(promo.endsAt)}
              </td>
              <td className="px-4 py-3">
                {promo.redeemed}
                {promo.maxRedemptions !== null && ` / ${promo.maxRedemptions}`}
                {promo.reserved > 0 && <p className="text-xs">{promo.reserved} on booked rides</p>}
              </td>
              <td className="px-4 py-3">{formatTaka(promo.costPoisha)}</td>
              <td className="px-4 py-3 text-right">
                {promo.active ? (
                  <button
                    onClick={() => off.mutate(promo.id)}
                    disabled={off.isPending}
                    className="text-slate-500 hover:text-red-600"
                  >
                    Turn off
                  </button>
                ) : (
                  'Off'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function NewPromoForm() {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string>()
  const [form, setForm] = useState({
    code: '',
    description: '',
    discountType: 'percent' as 'percent' | 'flat',
    percent: '20',
    amount: '50',
    minFare: '0',
    vehicles: [] as VehicleType[],
    startsAt: '',
    endsAt: '',
    maxRedemptions: '',
    perRider: '1',
    firstRideOnly: false,
  })
  const set = (patch: Partial<typeof form>) => {
    setForm((old) => ({ ...old, ...patch }))
    setError(undefined)
  }
  const create = useMutation({
    mutationFn: createPromo,
    onSuccess: () => {
      setOpen(false)
      void queryClient.invalidateQueries({ queryKey: PROMOS_KEY })
    },
    onError: (err) => setError(err.message),
  })

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
      >
        New promo code
      </button>
    )
  }

  const submit = () => {
    const amountPoisha = parseTaka(form.amount)
    const minFarePoisha = parseTaka(form.minFare)
    const percent = Number(form.percent)
    if (!amountPoisha || minFarePoisha === null)
      return setError('Amounts must be in taka, e.g. 50 or 49.50')
    if (!form.startsAt || !form.endsAt) return setError('Choose when it starts and ends')
    const body: CreatePromoInput = {
      code: form.code,
      description: form.description,
      discountType: form.discountType,
      ...(form.discountType === 'percent' && { percentBps: Math.round(percent * 100) }),
      amountPoisha,
      minFarePoisha,
      vehicleTypes: form.vehicles,
      startsAt: new Date(form.startsAt).toISOString(),
      endsAt: new Date(form.endsAt).toISOString(),
      maxRedemptions: form.maxRedemptions ? Number(form.maxRedemptions) : null,
      perRiderLimit: Number(form.perRider) || 1,
      firstRideOnly: form.firstRideOnly,
    }
    create.mutate(body)
  }

  return (
    <form
      className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm md:grid-cols-3"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <label className="flex flex-col gap-1">
        Code
        <input
          className={`${input} font-mono uppercase`}
          value={form.code}
          onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
          placeholder="EID50"
          required
        />
      </label>
      <label className="flex flex-col gap-1 md:col-span-2">
        Description (shown to the team)
        <input
          className={input}
          value={form.description}
          onChange={(e) => set({ description: e.target.value })}
          required
        />
      </label>
      <label className="flex flex-col gap-1">
        Kind
        <select
          className={input}
          value={form.discountType}
          onChange={(e) => set({ discountType: e.target.value as 'percent' | 'flat' })}
        >
          <option value="percent">Percent off</option>
          <option value="flat">Taka off</option>
        </select>
      </label>
      {form.discountType === 'percent' && (
        <label className="flex flex-col gap-1">
          Percent
          <input
            className={input}
            type="number"
            min={1}
            max={100}
            value={form.percent}
            onChange={(e) => set({ percent: e.target.value })}
          />
        </label>
      )}
      <label className="flex flex-col gap-1">
        {form.discountType === 'percent' ? 'Most off per ride (taka)' : 'Taka off'}
        <input
          className={input}
          value={form.amount}
          onChange={(e) => set({ amount: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1">
        Minimum fare (taka)
        <input
          className={input}
          value={form.minFare}
          onChange={(e) => set({ minFare: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1">
        Starts
        <input
          className={input}
          type="datetime-local"
          value={form.startsAt}
          onChange={(e) => set({ startsAt: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1">
        Ends
        <input
          className={input}
          type="datetime-local"
          value={form.endsAt}
          onChange={(e) => set({ endsAt: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1">
        Total uses (empty = no limit)
        <input
          className={input}
          type="number"
          min={1}
          value={form.maxRedemptions}
          onChange={(e) => set({ maxRedemptions: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1">
        Uses per rider
        <input
          className={input}
          type="number"
          min={1}
          value={form.perRider}
          onChange={(e) => set({ perRider: e.target.value })}
        />
      </label>
      <fieldset className="flex flex-wrap items-center gap-3">
        <legend className="mb-1">Vehicles (none = all)</legend>
        {VEHICLE_TYPES.map((type) => (
          <label key={type} className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={form.vehicles.includes(type)}
              onChange={(e) =>
                set({
                  vehicles: e.target.checked
                    ? [...form.vehicles, type]
                    : form.vehicles.filter((v) => v !== type),
                })
              }
            />
            {type}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={form.firstRideOnly}
          onChange={(e) => set({ firstRideOnly: e.target.checked })}
        />
        First ride only
      </label>
      <div className="flex items-center justify-end gap-3 md:col-span-3">
        {error && <p className="mr-auto text-red-600">{error}</p>}
        <button type="button" onClick={() => setOpen(false)} className="text-slate-500">
          Cancel
        </button>
        <button
          type="submit"
          disabled={create.isPending}
          className="rounded-lg bg-emerald-600 px-4 py-1.5 font-medium text-white hover:bg-emerald-700"
        >
          Create
        </button>
      </div>
    </form>
  )
}

function GrantCreditForm() {
  const [phone, setPhone] = useState('')
  const [taka, setTaka] = useState('')
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const grant = useMutation({
    mutationFn: (amountPoisha: number) =>
      grantCredit({ phone, amountPoisha, reason }, `credit-${phone}-${Date.now().toString(36)}`),
    onSuccess: (result) => {
      setMessage({
        ok: true,
        text: `Done. ${phone} now has ${formatTaka(result.balancePoisha)} credit.`,
      })
      setTaka('')
      setReason('')
    },
    onError: (err) => setMessage({ ok: false, text: err.message }),
  })
  return (
    <form
      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm"
      onSubmit={(event) => {
        event.preventDefault()
        const amountPoisha = parseTaka(taka)
        if (!amountPoisha) return setMessage({ ok: false, text: 'Enter taka, e.g. 50' })
        grant.mutate(amountPoisha)
      }}
    >
      <h2 className="text-lg font-semibold text-slate-900">Give ride credit</h2>
      <p className="text-slate-500">For a bad ride or an apology. Written to the audit log.</p>
      <div className="grid gap-3 md:grid-cols-3">
        <input
          className={input}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Rider phone 01XXXXXXXXX"
          aria-label="Rider phone"
        />
        <input
          className={input}
          value={taka}
          onChange={(e) => setTaka(e.target.value)}
          placeholder="Taka"
          aria-label="Amount in taka"
        />
        <input
          className={input}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason"
          aria-label="Reason"
        />
      </div>
      <div className="flex items-center justify-end gap-3">
        {message && (
          <p className={`mr-auto ${message.ok ? 'text-emerald-700' : 'text-red-600'}`}>
            {message.text}
          </p>
        )}
        <button
          type="submit"
          disabled={grant.isPending}
          className="rounded-lg bg-emerald-600 px-4 py-1.5 font-medium text-white hover:bg-emerald-700"
        >
          Give credit
        </button>
      </div>
    </form>
  )
}
