import { z } from 'zod'
import { VehicleTypeSchema } from './user.js'
import type { VehicleType } from './user.js'

/** Body of POST /admin/quests: "10 rides between 5 and 9 pm → ৳200". */
export const CreateQuestSchema = z
  .object({
    titleBn: z.string().trim().min(3).max(80),
    titleEn: z.string().trim().min(3).max(80),
    /** Empty = every vehicle type. */
    vehicleTypes: z.array(VehicleTypeSchema).max(3).default([]),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    targetRides: z.number().int().min(1).max(500),
    rewardPoisha: z.number().int().min(100).max(1_000_000),
  })
  .refine((input) => Date.parse(input.endsAt) > Date.parse(input.startsAt), {
    message: 'The end must be after the start',
    path: ['endsAt'],
  })
export type CreateQuestInput = z.infer<typeof CreateQuestSchema>

/** A quest as a driver sees it, with their progress. */
export interface DriverQuest {
  id: string
  titleBn: string
  titleEn: string
  vehicleTypes: VehicleType[]
  startsAt: string
  endsAt: string
  targetRides: number
  rewardPoisha: number
  rides: number
  rewardedAt: string | null
}

/** A quest in the admin list. */
export interface AdminQuest {
  id: string
  titleBn: string
  titleEn: string
  vehicleTypes: VehicleType[]
  startsAt: string
  endsAt: string
  targetRides: number
  rewardPoisha: number
  active: boolean
  /** Drivers with at least one ride counted, and those who reached the target. */
  drivers: number
  completed: number
  costPoisha: number
  createdAt: string
}
