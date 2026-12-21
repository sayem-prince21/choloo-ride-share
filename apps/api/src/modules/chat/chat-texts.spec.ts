import { describe, expect, it } from 'vitest'
import { newMessageText } from './chat-texts.js'

describe('chat push text', () => {
  it('names who wrote it, in the phone language', () => {
    expect(newMessageText('driver', 'আসছি', 'bn')).toEqual({ title: 'চালকের মেসেজ', body: 'আসছি' })
    expect(newMessageText('rider', 'At the gate', 'en').title).toBe('Message from your rider')
  })

  it('cuts long messages for the lock screen', () => {
    const body = newMessageText('rider', 'x'.repeat(500), 'en').body
    expect(body).toHaveLength(120)
    expect(body.endsWith('…')).toBe(true)
  })
})
