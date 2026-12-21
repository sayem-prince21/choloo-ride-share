import { ADMIN_PERMISSIONS, adminCan } from '@choloo/types'
import { describe, expect, it } from 'vitest'

describe('admin permissions', () => {
  it('lets a super admin do everything', () => {
    for (const permission of Object.keys(ADMIN_PERMISSIONS) as (keyof typeof ADMIN_PERMISSIONS)[]) {
      expect(adminCan('super_admin', permission)).toBe(true)
    }
  })

  it('keeps support away from the team and the audit log', () => {
    expect(adminCan('support', 'trips.view')).toBe(true)
    expect(adminCan('support', 'trips.cancel')).toBe(true)
    expect(adminCan('support', 'team.manage')).toBe(false)
    expect(adminCan('support', 'audit.view')).toBe(false)
  })

  it('denies everything without an admin role', () => {
    expect(adminCan(null, 'trips.view')).toBe(false)
    expect(adminCan(undefined, 'trips.view')).toBe(false)
  })
})
