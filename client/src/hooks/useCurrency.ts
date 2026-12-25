import { useLocalStorage } from 'usehooks-ts'

import { formatCurrency } from '../lib/utils'
import { useFiat } from './useHono'

export function useCurrency() {
  const [savedCurrency, setCurrency] = useLocalStorage<string | undefined>(
    'currency',
    'ETH'
  )
  const { data: fiat } = useFiat()

  // Without a rate for the saved currency (e.g. the RPC node is down), show
  // ETH but keep the user's choice for when rates are back.
  const currency =
    fiat && !fiat.array.some((item) => item.label === savedCurrency)
      ? 'ETH'
      : savedCurrency

  // Undefined until the rates load
  function formatEthValue(eth: number) {
    return fiat && formatCurrency(eth / fiat.getRate(currency), currency)
  }

  return {
    currency,
    setCurrency,
    formatEthValue,
  }
}
