import type { AddTeamMemberInput, AdminRole, User } from '@choloo/types'
import { http } from '../../shared/api/http'

export const teamApi = {
  list: () => http<User[]>('/admin/team'),
  add: (input: AddTeamMemberInput) =>
    http<User>('/admin/team', { method: 'POST', body: JSON.stringify(input) }),
  changeRole: (id: string, adminRole: AdminRole) =>
    http<User>(`/admin/team/${id}`, { method: 'PATCH', body: JSON.stringify({ adminRole }) }),
  remove: (id: string) => http<void>(`/admin/team/${id}`, { method: 'DELETE' }),
}
