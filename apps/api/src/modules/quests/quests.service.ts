import { randomUUID } from 'node:crypto'
import type { OnModuleInit } from '@nestjs/common'
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { AdminQuest, CreateQuestInput, DriverQuest, VehicleType } from '@choloo/types'
import { and, desc, eq, gt, inArray, isNull, lte, sql } from 'drizzle-orm'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { questProgress, quests, users } from '../../infrastructure/database/schema.js'
import { OutboxService } from '../../infrastructure/outbox/outbox.service.js'
import { AuditService } from '../audit/audit.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { PushService } from '../notifications/push.service.js'
import { questBonusPostings } from '../payments/domain/postings.js'
import { LedgerService } from '../payments/ledger.service.js'

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]
type QuestRow = typeof quests.$inferSelect

const QUEST_COMPLETED = 'quest.completed'
/** Ledger memo prefix for bonuses; earnings reports pick them out by it. */
export const QUEST_BONUS_MEMO = 'Quest bonus: '
/** Drivers also see quests starting within this many days. */
const UPCOMING_DAYS = 7

/** Matches quests open for this vehicle type (an empty list means every type). */
const forVehicle = (vehicle: VehicleType) =>
  sql`(cardinality(${quests.vehicleTypes}) = 0 OR ${vehicle} = ANY(${quests.vehicleTypes}))`

/** Ride-count bonuses for drivers: "10 rides between 5 and 9 pm → ৳200". */
@Injectable()
export class QuestsService implements OnModuleInit {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ledger: LedgerService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly push: PushService,
  ) {}

  onModuleInit(): void {
    this.outbox.register<{ driverId: string; questId: string }>(QUEST_COMPLETED, ({ payload }) =>
      this.tellDriver(payload.driverId, payload.questId),
    )
  }

  /**
   * Inside the transaction that completes a ride: counts it for every open quest and pays
   * any bonus just reached. Being in that transaction means each ride counts exactly once.
   */
  async recordRide(
    tx: Tx,
    trip: { driverId: string | null; vehicleType: VehicleType },
  ): Promise<void> {
    if (!trip.driverId) return
    const driverId = trip.driverId
    const now = new Date()
    const open = await tx
      .select()
      .from(quests)
      .where(
        and(
          eq(quests.active, true),
          lte(quests.startsAt, now),
          gt(quests.endsAt, now),
          forVehicle(trip.vehicleType),
        ),
      )
    for (const quest of open) {
      const [progress] = await tx
        .insert(questProgress)
        .values({ questId: quest.id, driverId, rides: 1 })
        .onConflictDoUpdate({
          target: [questProgress.questId, questProgress.driverId],
          set: { rides: sql`${questProgress.rides} + 1`, updatedAt: now },
        })
        .returning()
      if (!progress || progress.rides < quest.targetRides || progress.rewardedAt) continue
      const [won] = await tx
        .update(questProgress)
        .set({ rewardedAt: now })
        .where(
          and(
            eq(questProgress.questId, quest.id),
            eq(questProgress.driverId, driverId),
            isNull(questProgress.rewardedAt),
          ),
        )
        .returning()
      if (!won) continue
      await this.ledger.post(tx, randomUUID(), questBonusPostings(driverId, quest.rewardPoisha), {
        memo: `${QUEST_BONUS_MEMO}${quest.titleEn}`,
      })
      await this.outbox.add(tx, QUEST_COMPLETED, driverId, { driverId, questId: quest.id })
    }
  }

  /** Open and soon-starting quests for this driver's vehicle, with their progress. */
  async forDriver(driverId: string, vehicle: VehicleType | null): Promise<DriverQuest[]> {
    if (!vehicle) return []
    const now = new Date()
    const soon = new Date(now.getTime() + UPCOMING_DAYS * 86_400_000)
    const rows = await this.db
      .select({ quest: quests, progress: questProgress })
      .from(quests)
      .leftJoin(
        questProgress,
        and(eq(questProgress.questId, quests.id), eq(questProgress.driverId, driverId)),
      )
      .where(
        and(
          eq(quests.active, true),
          gt(quests.endsAt, now),
          lte(quests.startsAt, soon),
          forVehicle(vehicle),
        ),
      )
      .orderBy(quests.startsAt)
    return rows.map(({ quest, progress }) => ({
      id: quest.id,
      titleBn: quest.titleBn,
      titleEn: quest.titleEn,
      vehicleTypes: quest.vehicleTypes,
      startsAt: quest.startsAt.toISOString(),
      endsAt: quest.endsAt.toISOString(),
      targetRides: quest.targetRides,
      rewardPoisha: quest.rewardPoisha,
      rides: progress?.rides ?? 0,
      rewardedAt: progress?.rewardedAt?.toISOString() ?? null,
    }))
  }

  // --- Admin

  async list(): Promise<AdminQuest[]> {
    const rows = await this.db.select().from(quests).orderBy(desc(quests.createdAt)).limit(200)
    if (rows.length === 0) return []
    const stats = await this.db
      .select({
        questId: questProgress.questId,
        drivers: sql<number>`count(*)::int`,
        completed: sql<number>`count(${questProgress.rewardedAt})::int`,
      })
      .from(questProgress)
      .where(
        inArray(
          questProgress.questId,
          rows.map((row) => row.id),
        ),
      )
      .groupBy(questProgress.questId)
    const byQuest = new Map(stats.map((s) => [s.questId, s]))
    return rows.map((row) => {
      const s = byQuest.get(row.id)
      return {
        ...toAdmin(row),
        drivers: s?.drivers ?? 0,
        completed: s?.completed ?? 0,
        costPoisha: (s?.completed ?? 0) * row.rewardPoisha,
      }
    })
  }

  async create(admin: AuthUser, input: CreateQuestInput): Promise<AdminQuest> {
    const row = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(quests)
        .values({
          titleBn: input.titleBn,
          titleEn: input.titleEn,
          vehicleTypes: input.vehicleTypes,
          startsAt: new Date(input.startsAt),
          endsAt: new Date(input.endsAt),
          targetRides: input.targetRides,
          rewardPoisha: input.rewardPoisha,
          createdBy: admin.id,
        })
        .returning()
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'quest.created',
          targetType: 'quest',
          targetId: created!.id,
          details: { title: input.titleEn },
        },
        tx,
      )
      return created!
    })
    return { ...toAdmin(row), drivers: 0, completed: 0, costPoisha: 0 }
  }

  /** Stops counting new rides. Bonuses already reached stay paid. */
  async deactivate(admin: AuthUser, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(quests)
        .set({ active: false })
        .where(and(eq(quests.id, id), eq(quests.active, true)))
        .returning({ title: quests.titleEn })
      if (!row) {
        const [exists] = await tx.select({ id: quests.id }).from(quests).where(eq(quests.id, id))
        throw exists
          ? new ConflictException('Already turned off')
          : new NotFoundException('Quest not found')
      }
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'quest.deactivated',
          targetType: 'quest',
          targetId: id,
          details: { title: row.title },
        },
        tx,
      )
    })
  }

  private async tellDriver(driverId: string, questId: string): Promise<void> {
    const [row] = await this.db
      .select({ quest: quests, exists: users.id })
      .from(quests)
      .innerJoin(users, eq(users.id, driverId))
      .where(eq(quests.id, questId))
    if (!row) return
    const taka = (row.quest.rewardPoisha / 100).toLocaleString('en-BD')
    await this.push.notifyUsers(
      [driverId],
      (language) =>
        language === 'bn'
          ? {
              title: `৳${taka} বোনাস পেয়েছেন!`,
              body: `"${row.quest.titleBn}" শেষ হয়েছে। টাকা আপনার আয়ে যোগ হয়েছে।`,
            }
          : {
              title: `You earned a ৳${taka} bonus!`,
              body: `"${row.quest.titleEn}" done. It's been added to your earnings.`,
            },
      { kind: 'quest' },
    )
  }
}

function toAdmin(row: QuestRow): Omit<AdminQuest, 'drivers' | 'completed' | 'costPoisha'> {
  return {
    id: row.id,
    titleBn: row.titleBn,
    titleEn: row.titleEn,
    vehicleTypes: row.vehicleTypes,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    targetRides: row.targetRides,
    rewardPoisha: row.rewardPoisha,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  }
}
