import { Suspense, lazy } from 'react'
import { useMediaQuery } from 'usehooks-ts'

import { RefreshPortfolioButton } from '@/components/PortfolioCard'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useCurrency } from '@/hooks/useCurrency'
import {
  useBalances,
  useEthValuesByAccount,
  useFiat,
  useNetworthTimeSeries,
} from '@/hooks/useHono'
import { formatCurrency } from '@/lib/utils'

const NetworthChart = lazy(() => import('@/components/NetworthChart'))

function PortfolioHistory({ currency }: { currency: 'ETH' | 'USD' }) {
  const { data } = useNetworthTimeSeries(currency)
  if (!data || data.length <= 5) return null

  return (
    <Suspense fallback={<div className="h-[250px] w-full" />}>
      <NetworthChart currency={currency} allNetworthData={data} />
    </Suspense>
  )
}

export function Home() {
  const balances = useBalances()
  const { currency } = useCurrency()
  const { data: fiat } = useFiat()
  const ethValuesByAccount = useEthValuesByAccount()
  const isDesktop = useMediaQuery('(min-width: 64rem)')

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <span className="text-2xl font-semibold">EVM Portfolio</span>
        <RefreshPortfolioButton />
      </div>

      <Card>
        <CardContent className="flex items-center justify-center gap-6">
          <div className="flex flex-col items-center justify-center gap-2">
            <h1 className="text-5xl font-semibold">
              {(() => {
                if (fiat && currency) {
                  return formatCurrency(
                    (balances.data?.totalEthValue ?? 0) /
                      fiat.getRate(currency),
                    currency
                  )
                }

                return '...'
              })()}
            </h1>

            <span className="text-muted-foreground min-w-48 text-center text-sm">
              Total value
            </span>
          </div>

          {isDesktop && (currency === 'USD' || currency === 'ETH') && (
            <PortfolioHistory currency={currency} />
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Chains</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {balances.data?.ethValueByChain.map((chain) => (
              <div
                key={chain.id}
                className="flex items-center justify-between gap-4"
              >
                <h2>{chain.name}</h2>
                {fiat && currency && (
                  <span>
                    {formatCurrency(
                      chain.totalEthValue / fiat.getRate(currency),
                      currency
                    )}
                  </span>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Accounts</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {ethValuesByAccount.data?.map((account) => (
              <div
                key={account.owner.id}
                className="flex items-center justify-between gap-4"
              >
                <span>{account.owner.name}</span>
                {fiat && currency && (
                  <span>
                    {formatCurrency(
                      account.ethValue / fiat.getRate(currency),
                      currency
                    )}
                  </span>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  )
}
