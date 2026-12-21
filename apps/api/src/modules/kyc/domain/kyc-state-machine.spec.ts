import { requiredKycDocuments } from '@choloo/types'
import { describe, expect, it } from 'vitest'
import { InvalidKycTransitionError, canEditOrSubmit, decide } from './kyc-state-machine.js'

describe('KYC decisions', () => {
  it('approves or rejects only what is waiting for review', () => {
    expect(decide('pending_review', 'approve')).toBe('approved')
    expect(decide('pending_review', 'reject')).toBe('rejected')
    expect(() => decide('incomplete', 'approve')).toThrow(InvalidKycTransitionError)
    expect(() => decide('approved', 'approve')).toThrow(InvalidKycTransitionError)
  })

  it('suspends approved drivers and reinstates suspended ones', () => {
    expect(decide('approved', 'suspend')).toBe('suspended')
    expect(decide('suspended', 'reinstate')).toBe('approved')
    expect(() => decide('pending_review', 'suspend')).toThrow(InvalidKycTransitionError)
    expect(() => decide('rejected', 'reinstate')).toThrow(InvalidKycTransitionError)
  })

  it('lets drivers edit only while preparing or after a rejection', () => {
    expect(canEditOrSubmit('incomplete')).toBe(true)
    expect(canEditOrSubmit('rejected')).toBe(true)
    expect(canEditOrSubmit('pending_review')).toBe(false)
    expect(canEditOrSubmit('approved')).toBe(false)
    expect(canEditOrSubmit('suspended')).toBe(false)
  })

  it('needs a fitness certificate for cars and CNGs but not bikes', () => {
    expect(requiredKycDocuments('bike')).not.toContain('fitness_certificate')
    expect(requiredKycDocuments('car')).toContain('fitness_certificate')
    expect(requiredKycDocuments('cng')).toContain('fitness_certificate')
    expect(requiredKycDocuments('bike')).toContain('selfie')
  })
})
