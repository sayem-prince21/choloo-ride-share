import { Injectable } from '@nestjs/common'
import type { Database } from '../../infrastructure/database/database.module.js'
import { ledgerEntries } from '../../infrastructure/database/schema.js'
import { isBalanced } from './domain/postings.js'
import type { Posting } from './domain/postings.js'

type Writer = Pick<Database, 'insert'>

/** Writes balanced transactions to the double-entry ledger (inside the caller's transaction). */
@Injectable()
export class LedgerService {
  async post(
    tx: Writer,
    transactionId: string,
    postings: Posting[],
    links: { tripId?: string; paymentId?: string; memo: string },
  ): Promise<void> {
    // The database checks this again at commit; failing early gives a clearer error.
    if (!isBalanced(postings)) throw new Error(`Unbalanced ledger transaction ${transactionId}`)
    await tx.insert(ledgerEntries).values(
      postings.map((posting) => ({
        transactionId,
        account: posting.account,
        ownerId: posting.ownerId,
        direction: posting.direction,
        amountPoisha: posting.amountPoisha,
        tripId: links.tripId ?? null,
        paymentId: links.paymentId ?? null,
        memo: links.memo,
      })),
    )
  }
}
