import type { Context } from 'hono'

import { getRateToEth } from '../price'

// Rates come from mainnet RPC. If the node is slow or unreachable, answer with
// the ETH-only fallback instead of leaving the UI waiting on retries.
const FIAT_TIMEOUT_MS = 5000

export async function getFiat(c: Context) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('Fiat rates timed out')),
        FIAT_TIMEOUT_MS
      )
    })
    const rates = Promise.all([
      getRateToEth({
        address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        decimals: 6,
        chainId: 1,
      }),
      getRateToEth({
        address: '0x1abaea1f7c830bd89acc67ec4af516284b1bc33c',
        decimals: 6,
        chainId: 1,
      }),
    ])
    const [usd, eur] = await Promise.race([rates, timeout])

    const data = { usd, eur, eth: 1 }

    const array = Object.entries(data).map(([key, value]) => ({
      label: key.toUpperCase(),
      rateToEth: value,
    }))

    return c.json(array)
  } catch {
    return c.json([
      {
        label: 'ETH',
        rateToEth: 1,
      },
    ])
  } finally {
    clearTimeout(timer)
  }
}
