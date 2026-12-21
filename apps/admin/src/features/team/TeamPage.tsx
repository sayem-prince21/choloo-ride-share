import { ADMIN_ROLES, AddTeamMemberSchema } from '@choloo/types'
import type { AdminRole, User } from '@choloo/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { ADMIN_ROLE_LABELS } from '../../shared/lib/admin-roles'
import { formatDateTime } from '../../shared/lib/format'
import { Button } from '../../shared/ui/Button'
import { TextField } from '../../shared/ui/TextField'
import { useSession } from '../auth/session'
import { teamApi } from './api'

const TEAM_KEY = ['admin', 'team']

export function TeamPage() {
  const myId = useSession((state) => state.session?.user.id)
  const team = useQuery({ queryKey: TEAM_KEY, queryFn: teamApi.list })

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Team</h1>
        <p className="text-sm text-slate-500">
          Super admins can do everything. Support can view and cancel trips, but can't change fares,
          approvals or the team.
        </p>
      </header>

      <AddMemberForm />

      {team.isPending && <p className="text-slate-500">Loading team…</p>}
      {team.isError && (
        <p className="text-red-600">Could not load the team: {team.error.message}</p>
      )}
      {team.data && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Phone</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Since</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {team.data.map((member) => (
                <MemberRow key={member.id} member={member} isMe={member.id === myId} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function AddMemberForm() {
  const queryClient = useQueryClient()
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [adminRole, setAdminRole] = useState<AdminRole>('support')
  const [formError, setFormError] = useState<string>()

  const add = useMutation({
    mutationFn: teamApi.add,
    onSuccess: () => {
      setPhone('')
      setName('')
      void queryClient.invalidateQueries({ queryKey: TEAM_KEY })
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = AddTeamMemberSchema.safeParse({ phone, adminRole, name: name || undefined })
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message)
      return
    }
    setFormError(undefined)
    add.mutate(parsed.data)
  }

  return (
    <form
      onSubmit={submit}
      className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end"
    >
      <TextField
        label="Mobile number"
        value={phone}
        onChange={setPhone}
        placeholder="017XXXXXXXX"
      />
      <TextField label="Name (optional)" value={name} onChange={setName} />
      <label className="space-y-1 text-sm">
        <span className="block font-medium text-slate-700">Role</span>
        <RoleSelect value={adminRole} onChange={setAdminRole} />
      </label>
      <Button type="submit" loading={add.isPending} className="sm:w-auto">
        Add to team
      </Button>
      {(formError ?? add.error?.message) && (
        <p className="text-sm text-red-600 sm:col-span-4">{formError ?? add.error?.message}</p>
      )}
      <p className="text-xs text-slate-500 sm:col-span-4">
        They sign in to this panel with that number. A driver's number can't be added.
      </p>
    </form>
  )
}

function MemberRow({ member, isMe }: { member: User; isMe: boolean }) {
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: TEAM_KEY })
  const [confirmRemove, setConfirmRemove] = useState(false)

  const changeRole = useMutation({
    mutationFn: (adminRole: AdminRole) => teamApi.changeRole(member.id, adminRole),
    onSuccess: refresh,
  })
  const remove = useMutation({ mutationFn: () => teamApi.remove(member.id), onSuccess: refresh })
  const error = changeRole.error ?? remove.error

  return (
    <tr>
      <td className="px-4 py-3">
        {member.name ?? '—'}
        {isMe && <span className="ml-2 text-xs text-slate-400">(you)</span>}
      </td>
      <td className="px-4 py-3">{member.phone}</td>
      <td className="px-4 py-3">
        {isMe || !member.adminRole ? (
          member.adminRole && ADMIN_ROLE_LABELS[member.adminRole]
        ) : (
          <RoleSelect
            value={member.adminRole}
            onChange={(role) => changeRole.mutate(role)}
            disabled={changeRole.isPending}
          />
        )}
      </td>
      <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(member.createdAt)}</td>
      <td className="px-4 py-3 text-right whitespace-nowrap">
        {!isMe &&
          (confirmRemove ? (
            <span className="space-x-3">
              <button
                onClick={() => remove.mutate()}
                className="font-medium text-red-600 hover:text-red-700"
                disabled={remove.isPending}
              >
                Remove access
              </button>
              <button onClick={() => setConfirmRemove(false)} className="text-slate-500">
                Keep
              </button>
            </span>
          ) : (
            <button
              onClick={() => setConfirmRemove(true)}
              className="text-slate-500 hover:text-red-600"
            >
              Remove
            </button>
          ))}
        {error && <p className="text-xs text-red-600">{error.message}</p>}
      </td>
    </tr>
  )
}

function RoleSelect({
  value,
  onChange,
  disabled,
}: {
  value: AdminRole
  onChange: (role: AdminRole) => void
  disabled?: boolean
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as AdminRole)}
      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
    >
      {ADMIN_ROLES.map((role) => (
        <option key={role} value={role}>
          {ADMIN_ROLE_LABELS[role]}
        </option>
      ))}
    </select>
  )
}
