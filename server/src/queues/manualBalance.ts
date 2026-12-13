import type { Kysely } from 'kysely'

import type { Tables } from '../db'

export async function refreshManualBalance(
  db: Kysely<Tables>,
  owner: number,
  token: number,
  rateToEth: number
) {
  // The user may edit or delete the holding while the price request is in flight.
  await db
    .updateTable('balances')
    .set((eb) => ({
      ethValue: eb('balance', '*', rateToEth),
      updatedAt: new Date().toISOString(),
    }))
    .where('owner', '=', owner)
    .where('token', '=', token)
    .execute()
}
