import { VEHICLE_TYPES } from '@choloo/types'
import type { AdminQuest, CreateQuestInput, VehicleType } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { http } from '../../shared/api/http'
import { formatDateTime, formatTaka, parseTaka } from '../../shared/lib/format'

const KEY = ['admin', 'quests']
const input = 'rounded-lg border border-slate-300 px-3 py-1.5 text-sm'
const listQuests = (): Promise<AdminQuest[]> => http('/admin/quests')

/** Driver bonus quests: N finished rides in a time window → a bonus Choloo pays. */
export function QuestsPage() {
  const queryClient = useQueryClient()
  const quests = useQuery({ queryKey: KEY, queryFn: listQuests })
  const off = useMutation({
    mutationFn: (id: string) => http<void>(`/admin/quests/${id}/deactivate`, { method: 'POST' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Driver quests</h1>
        <p className="text-sm text-slate-500">
          Rides count when they finish inside the window. Each driver is paid once per quest.
        </p>
      </header>
      <NewQuestForm />
      {quests.data && quests.data.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Quest</th>
                <th className="px-4 py-3 font-medium">Goal</th>
                <th className="px-4 py-3 font-medium">Runs</th>
                <th className="px-4 py-3 font-medium">Drivers</th>
                <th className="px-4 py-3 font-medium">Cost</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {quests.data.map((quest) => (
                <tr key={quest.id} className={quest.active ? '' : 'text-slate-400'}>
                  <td className="px-4 py-3">
                    {quest.titleEn}
                    <p className="text-xs text-slate-500">{quest.titleBn}</p>
                  </td>
                  <td className="px-4 py-3">
                    {quest.targetRides} rides → {formatTaka(quest.rewardPoisha)}
                    <p className="text-xs">
                      {quest.vehicleTypes.length ? quest.vehicleTypes.join(', ') : 'all vehicles'}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap">
                    {formatDateTime(quest.startsAt)}
                    <br />→ {formatDateTime(quest.endsAt)}
                  </td>
                  <td className="px-4 py-3">
                    {quest.completed} done / {quest.drivers} started
                  </td>
                  <td className="px-4 py-3">{formatTaka(quest.costPoisha)}</td>
                  <td className="px-4 py-3 text-right">
                    {quest.active ? (
                      <button
                        onClick={() => off.mutate(quest.id)}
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
      )}
    </section>
  )
}

function NewQuestForm() {
  const queryClient = useQueryClient()
  const [form, setForm] = useState({
    titleBn: '',
    titleEn: '',
    target: '10',
    reward: '200',
    startsAt: '',
    endsAt: '',
    vehicles: [] as VehicleType[],
  })
  const [error, setError] = useState<string>()
  const set = (patch: Partial<typeof form>) => {
    setForm((old) => ({ ...old, ...patch }))
    setError(undefined)
  }
  const create = useMutation({
    mutationFn: (body: CreateQuestInput) =>
      http<AdminQuest>('/admin/quests', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      setForm((old) => ({ ...old, titleBn: '', titleEn: '' }))
      void queryClient.invalidateQueries({ queryKey: KEY })
    },
    onError: (e) => setError(e.message),
  })
  return (
    <form
      className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm md:grid-cols-3"
      onSubmit={(event) => {
        event.preventDefault()
        const rewardPoisha = parseTaka(form.reward)
        if (!rewardPoisha) return setError('Bonus in taka, e.g. 200')
        if (!form.startsAt || !form.endsAt) return setError('Choose start and end')
        create.mutate({
          titleBn: form.titleBn,
          titleEn: form.titleEn,
          vehicleTypes: form.vehicles,
          // The browser's local time; the admin team works in Dhaka.
          startsAt: new Date(form.startsAt).toISOString(),
          endsAt: new Date(form.endsAt).toISOString(),
          targetRides: Number(form.target),
          rewardPoisha,
        })
      }}
    >
      <label className="flex flex-col gap-1">
        Title (Bangla, drivers see it)
        <input
          className={input}
          value={form.titleBn}
          onChange={(e) => set({ titleBn: e.target.value })}
          required
        />
      </label>
      <label className="flex flex-col gap-1">
        Title (English)
        <input
          className={input}
          value={form.titleEn}
          onChange={(e) => set({ titleEn: e.target.value })}
          required
        />
      </label>
      <label className="flex flex-col gap-1">
        Rides needed
        <input
          className={input}
          type="number"
          min={1}
          value={form.target}
          onChange={(e) => set({ target: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1">
        Bonus (taka)
        <input
          className={input}
          value={form.reward}
          onChange={(e) => set({ reward: e.target.value })}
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
      <fieldset className="flex items-center gap-3">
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
      <div className="flex items-center justify-end gap-3 md:col-span-2">
        {error && <p className="mr-auto text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={create.isPending}
          className="rounded-lg bg-emerald-600 px-4 py-1.5 font-medium text-white hover:bg-emerald-700"
        >
          Create quest
        </button>
      </div>
    </form>
  )
}
