import { randomInt } from 'node:crypto'
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { and, count, eq, gte, isNull } from 'drizzle-orm'
import { isUniqueViolation } from '../../common/database/errors.js'
import type { Env } from '../../config/env.js'
import { CREDIT_MEMOS } from './memos.js'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { referrals, trips, users } from '../../infrastructure/database/schema.js'

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]
type Grant = (riderId: string, amountPoisha: number, memo: string) => Promise<void>

/** Letters and digits that can't be confused when read out (no 0/O, 1/I/L). */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 7
/** A friend's code can be entered this long after signing up, and only before the first ride. */
const APPLY_WINDOW_DAYS = 14

/** Invite a friend: both get ride credit once the friend finishes their first ride. */
@Injectable()
export class ReferralService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
  ) {}

  get rewardPoisha(): number {
    return this.config.get('REFERRAL_REWARD_POISHA', { infer: true })
  }

  /** The rider's code, made on first use. */
  async codeFor(riderId: string): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const [row] = await this.db
        .select({ code: users.referralCode })
        .from(users)
        .where(eq(users.id, riderId))
      if (row?.code) return row.code
      const code = Array.from(
        { length: CODE_LENGTH },
        () => ALPHABET[randomInt(ALPHABET.length)],
      ).join('')
      try {
        await this.db
          .update(users)
          .set({ referralCode: code })
          .where(and(eq(users.id, riderId), isNull(users.referralCode)))
      } catch (error) {
        if (!isUniqueViolation(error, 'users_referral_code_unique')) throw error
      }
    }
    throw new Error('Could not make a referral code')
  }

  /** Can this rider still enter a friend's code? */
  async canApply(riderId: string): Promise<boolean> {
    const [user] = await this.db
      .select({ createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, riderId))
    if (!user || Date.now() - user.createdAt.getTime() > APPLY_WINDOW_DAYS * 86_400_000)
      return false
    const [[referred], [rides]] = await Promise.all([
      this.db.select({ n: count() }).from(referrals).where(eq(referrals.refereeId, riderId)),
      this.db
        .select({ n: count() })
        .from(trips)
        .where(and(eq(trips.riderId, riderId), eq(trips.status, 'completed'))),
    ])
    return (referred?.n ?? 0) === 0 && (rides?.n ?? 0) === 0
  }

  async apply(riderId: string, code: string): Promise<void> {
    if (!(await this.canApply(riderId))) {
      throw new ConflictException('Friend codes work only for new riders, before their first ride')
    }
    const [referrer] = await this.db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.referralCode, code))
    if (!referrer || referrer.role !== 'rider')
      throw new NotFoundException('No rider has this code')
    if (referrer.id === riderId)
      throw new UnprocessableEntityException("You can't use your own code")
    try {
      await this.db.insert(referrals).values({ referrerId: referrer.id, refereeId: riderId })
    } catch (error) {
      if (isUniqueViolation(error, 'referrals_referee_id_unique'))
        throw new ConflictException('You already used a friend code')
      throw error
    }
  }

  async friendsRewarded(riderId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(referrals)
      .where(and(eq(referrals.referrerId, riderId), eq(referrals.referrerRewarded, true)))
    return row?.n ?? 0
  }

  /**
   * Inside the completion transaction, before the status changes: if this is a referred
   * rider's first ride, both get their credit. The referral row is locked, so a retried
   * completion can't pay twice.
   */
  async rewardIfFirstRide(tx: Tx, riderId: string, grant: Grant): Promise<void> {
    const reward = this.rewardPoisha
    if (reward <= 0) return
    const [referral] = await tx
      .select()
      .from(referrals)
      .where(and(eq(referrals.refereeId, riderId), eq(referrals.status, 'pending')))
      .for('update')
    if (!referral) return
    const [done] = await tx
      .select({ n: count() })
      .from(trips)
      .where(and(eq(trips.riderId, riderId), eq(trips.status, 'completed')))
    if ((done?.n ?? 0) > 0) return

    const monthStart = new Date()
    monthStart.setUTCDate(1)
    monthStart.setUTCHours(0, 0, 0, 0)
    const [thisMonth] = await tx
      .select({ n: count() })
      .from(referrals)
      .where(
        and(
          eq(referrals.referrerId, referral.referrerId),
          eq(referrals.referrerRewarded, true),
          gte(referrals.rewardedAt, monthStart),
        ),
      )
    const referrerGetsIt =
      (thisMonth?.n ?? 0) < this.config.get('REFERRAL_MONTHLY_CAP', { infer: true })

    await grant(riderId, reward, CREDIT_MEMOS.welcome)
    if (referrerGetsIt) await grant(referral.referrerId, reward, CREDIT_MEMOS.friend)
    await tx
      .update(referrals)
      .set({ status: 'rewarded', referrerRewarded: referrerGetsIt, rewardedAt: new Date() })
      .where(eq(referrals.id, referral.id))
  }
}
