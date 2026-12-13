import { afterEach, beforeEach, expect, test } from 'bun:test'
import { CamelCasePlugin, Kysely } from 'kysely'
import { BunSqliteDialect } from 'kysely-bun-worker/normal'
import { zeroAddress } from 'viem'

import type { Tables } from '../src/db'
import { up } from '../src/db/migrations/001_initial_migrations'
import { refreshManualBalance } from '../src/queues/manualBalance'

let db: Kysely<Tables>

beforeEach(async () => {
  db = new Kysely<Tables>({
    dialect: new BunSqliteDialect({ url: ':memory:' }),
    plugins: [new CamelCasePlugin()],
  })
  await up(db)
  await db
    .insertInto('chains')
    .values({ id: 1, name: 'Ethereum', rpcUrl: '' })
    .execute()
  await db
    .insertInto('tokens')
    .values({
      address: zeroAddress,
      chain: 1,
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    })
    .execute()
  await db
    .insertInto('accounts')
    .values([{ name: 'First' }, { name: 'Second' }])
    .execute()
  await db
    .insertInto('balances')
    .values([
      { owner: 1, token: 1, balance: 2, ethValue: 0 },
      { owner: 2, token: 1, balance: 3, ethValue: 0 },
    ])
    .execute()
})

afterEach(async () => {
  await db.destroy()
})

test('price refresh uses the latest manual amount and only updates the selected holding', async () => {
  await db
    .updateTable('balances')
    .set({ balance: 1.5 })
    .where('owner', '=', 1)
    .execute()
  await refreshManualBalance(db, 1, 1, 0.25)
  expect(
    await db
      .selectFrom('balances')
      .select(['balance', 'ethValue'])
      .orderBy('owner')
      .execute()
  ).toEqual([
    { balance: 1.5, ethValue: 0.375 },
    { balance: 3, ethValue: 0 },
  ])
})

test('a late refresh leaves a deleted holding absent', async () => {
  await db.deleteFrom('balances').where('owner', '=', 1).execute()
  await refreshManualBalance(db, 1, 1, 1)
  expect(await db.selectFrom('balances').select('owner').execute()).toEqual([
    { owner: 2 },
  ])
})
