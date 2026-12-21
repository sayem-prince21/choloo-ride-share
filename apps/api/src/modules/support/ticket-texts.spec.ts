import { CreateTicketSchema } from '@choloo/types'
import { describe, expect, it } from 'vitest'
import { lostItemText, ticketReplyText } from './ticket-texts.js'

describe('ticket notifications', () => {
  it('tell the driver what was lost, with the ticket code', () => {
    const text = lostItemText('Black wallet', 'CH-12', 'bn')
    expect(text.body).toContain('Black wallet')
    expect(text.body).toContain('CH-12')
  })

  it('cut long support replies for the lock screen', () => {
    expect(ticketReplyText('CH-1', 'x'.repeat(400), 'en').body).toHaveLength(120)
  })
})

describe('CreateTicketSchema', () => {
  const trip = '6f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f'
  it('needs a trip for ride problems', () => {
    expect(
      CreateTicketSchema.safeParse({ category: 'fare_issue', description: 'Charged far too much' })
        .success,
    ).toBe(false)
    expect(
      CreateTicketSchema.safeParse({
        tripId: trip,
        category: 'fare_issue',
        description: 'Charged far too much',
      }).success,
    ).toBe(true)
  })

  it('needs the item for lost items', () => {
    expect(
      CreateTicketSchema.safeParse({
        tripId: trip,
        category: 'lost_item',
        description: 'Left it on the seat',
      }).success,
    ).toBe(false)
    expect(
      CreateTicketSchema.safeParse({
        tripId: trip,
        category: 'lost_item',
        description: 'Left it on the seat',
        itemDescription: 'Umbrella',
      }).success,
    ).toBe(true)
  })

  it('lets app problems go without a trip', () => {
    expect(
      CreateTicketSchema.safeParse({
        category: 'app_problem',
        description: 'Map is blank on my phone',
      }).success,
    ).toBe(true)
  })
})
