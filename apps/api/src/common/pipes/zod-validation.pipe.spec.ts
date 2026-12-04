import { BadRequestException } from '@nestjs/common'
import { RequestOtpSchema } from '@choloo/types'
import { ZodValidationPipe } from './zod-validation.pipe.js'

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(RequestOtpSchema)

  it('returns the parsed value when the input is valid', () => {
    expect(pipe.transform({ phone: ' 01712345678 ' })).toEqual({ phone: '01712345678' })
  })

  it('rejects invalid input with a 400 that names the field', () => {
    try {
      pipe.transform({ phone: '12345' })
      throw new Error('expected the pipe to throw')
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException)
      const body = (error as BadRequestException).getResponse() as {
        errors: { path: string }[]
      }
      expect(body.errors[0]?.path).toBe('phone')
    }
  })
})
