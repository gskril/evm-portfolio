import { useQueryClient } from '@tanstack/react-query'
import type { VariantProps } from 'class-variance-authority'
import { ChevronDownIcon, Pencil, Trash } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { z } from 'zod'
import { zfd } from 'zod-form-data'

import { useCurrency } from '../hooks/useCurrency'
import {
  honoClient,
  invalidateBalances,
  throwIfNotOk,
  useAccounts,
  useBalances,
  useFiat,
} from '../hooks/useHono'
import { formatCurrency, toFixed } from '../lib/utils'
import { Button } from './ui/button'
import { buttonVariants } from './ui/button-variants'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog'
import { Input } from './ui/input'
import { Label } from './ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table'

export function AccountCard() {
  const accounts = useAccounts()
  const queryClient = useQueryClient()
  const { data: balances, isLoading: loadingBalances } = useBalances()
  const { currency } = useCurrency()
  const { data: fiat } = useFiat()
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set())
  const [selectedTag, setSelectedTag] = useState('all')

  const tags = useMemo(
    () =>
      [
        ...new Set(accounts.data?.flatMap((account) => account.tags) ?? []),
      ].sort(),
    [accounts.data]
  )

  const filteredAccounts = useMemo(() => {
    if (selectedTag === 'all') return accounts.data
    return accounts.data?.filter((account) =>
      account.tags.includes(selectedTag)
    )
  }, [accounts.data, selectedTag])

  // Invert the per-token account breakdown into per-account holdings
  const holdingsByAccount = useMemo(() => {
    const map = new Map<
      number,
      {
        token: NonNullable<typeof balances>['tokens'][number]
        balance: number
        ethValue: number
      }[]
    >()

    for (const token of balances?.tokens ?? []) {
      for (const item of token.accountBreakdown) {
        const holdings = map.get(item.account.id) ?? []
        holdings.push({
          token,
          balance: item.balance,
          ethValue: item.ethValue,
        })
        map.set(item.account.id, holdings)
      }
    }

    for (const holdings of map.values()) {
      holdings.sort((a, b) => b.ethValue - a.ethValue)
    }

    return map
  }, [balances])

  const toggleRow = (accountId: number) => {
    setExpandedRows((prev) => {
      const newSet = new Set(prev)
      if (newSet.has(accountId)) {
        newSet.delete(accountId)
      } else {
        newSet.add(accountId)
      }
      return newSet
    })
  }

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Accounts</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={selectedTag} onValueChange={setSelectedTag}>
            <SelectTrigger className="w-44" aria-label="Filter accounts by tag">
              <SelectValue placeholder="Filter by tag" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tags</SelectItem>
              {tags.map((tag) => (
                <SelectItem key={tag} value={tag}>
                  {tag}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <AccountDialog prompt="Add" />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12"></TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Tags</TableHead>
              <TableHead>Address</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredAccounts?.map((account) => {
              const isExpanded = expandedRows.has(account.id)
              const holdings = holdingsByAccount.get(account.id) ?? []

              return (
                <Fragment key={account.id}>
                  <TableRow>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="-ml-2"
                        aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${account.name} holdings`}
                        aria-expanded={isExpanded}
                        onClick={() => toggleRow(account.id)}
                      >
                        <ChevronDownIcon
                          aria-hidden="true"
                          className={`h-4 w-4 transition-transform ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </Button>
                    </TableCell>
                    <TableCell>{account.name}</TableCell>
                    <TableCell>{account.description}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {account.tags.map((tag) => (
                          <span
                            key={tag}
                            className="bg-secondary text-secondary-foreground rounded-full px-2 py-0.5 text-xs"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>{account.address}</TableCell>

                    <TableCell className="flex justify-end gap-2">
                      <AccountDialog
                        selectedAccount={account}
                        prompt="Edit"
                        size="icon"
                        variant="outline"
                      />

                      <Button
                        variant="outline"
                        size="icon"
                        aria-label={`Delete ${account.name}`}
                        onClick={async () => {
                          if (
                            !window.confirm(
                              `Delete ${account.name}? Its saved balances will also be removed.`
                            )
                          ) {
                            return
                          }

                          const promise = honoClient.accounts[':id']
                            .$delete({ param: { id: account.id.toString() } })
                            .then(throwIfNotOk)

                          toast.promise(promise, {
                            loading: 'Deleting account...',
                            success: () => {
                              void queryClient.invalidateQueries({
                                queryKey: ['accounts'],
                              })
                              invalidateBalances(queryClient)
                              return 'Account deleted'
                            },
                            error: 'Failed to delete account',
                          })
                        }}
                      >
                        <Trash />
                      </Button>
                    </TableCell>
                  </TableRow>
                  {isExpanded && (
                    <TableRow>
                      <TableCell colSpan={6} className="p-0">
                        {holdings.length === 0 ? (
                          <div className="text-muted-foreground bg-muted/20 p-2 text-sm">
                            {loadingBalances
                              ? 'Loading holdings...'
                              : 'No assets found for this account.'}
                          </div>
                        ) : (
                          <div className="divide-border divide-y">
                            {holdings.map((holding, idx) => (
                              <div
                                key={holding.token.id}
                                className={`flex items-center justify-between p-2 text-sm ${
                                  idx % 2 === 0 ? 'bg-muted/20' : 'bg-muted'
                                }`}
                              >
                                <span
                                  className="font-medium"
                                  title={holding.token.symbol}
                                >
                                  {holding.token.name}{' '}
                                  <span className="text-muted-foreground font-normal">
                                    on {holding.token.chain.name}
                                  </span>
                                </span>
                                <div className="flex items-center gap-4">
                                  <span className="text-muted-foreground tabular-nums">
                                    {toFixed(holding.balance, 3)}{' '}
                                    {holding.token.symbol}
                                  </span>
                                  <span className="min-w-28 text-right font-medium tabular-nums">
                                    {fiat &&
                                      currency &&
                                      formatCurrency(
                                        holding.ethValue /
                                          fiat.getRate(currency),
                                        currency
                                      )}
                                  </span>
                                </div>
                              </div>
                            ))}
                            <div className="flex items-center justify-between p-2 text-sm font-semibold">
                              <span>Total</span>
                              <span className="min-w-28 text-right tabular-nums">
                                {fiat &&
                                  currency &&
                                  formatCurrency(
                                    holdings.reduce(
                                      (total, holding) =>
                                        total + holding.ethValue,
                                      0
                                    ) / fiat.getRate(currency),
                                    currency
                                  )}
                              </span>
                            </div>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              )
            })}
            {filteredAccounts?.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-muted-foreground py-8 text-center"
                >
                  {selectedTag === 'all'
                    ? 'No accounts yet.'
                    : 'No accounts found for the selected tag.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}

const addAccountSchema = zfd.formData({
  id: zfd.text(z.coerce.number().optional()),
  name: zfd.text(z.string().optional()),
  description: zfd.text(z.string().optional()),
  addressOrName: zfd.text(z.string().optional()),
  tags: zfd.text(z.string().optional()),
})

function AccountDialog({
  selectedAccount,
  prompt,
  ...buttonProps
}: {
  selectedAccount?: NonNullable<ReturnType<typeof useAccounts>['data']>[number]
  prompt: 'Add' | 'Edit'
} & VariantProps<typeof buttonVariants>) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)

  async function handleAddAccount(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formData = new FormData(e.target as HTMLFormElement)
    const safeParse = addAccountSchema.safeParse(formData)

    if (safeParse.error) {
      toast.error('Invalid form data')
      return
    }

    const { tags, ...account } = safeParse.data
    const json = {
      ...account,
      tags: [
        ...new Set(
          (tags ?? '')
            .split(',')
            .map((tag) => tag.trim().toLowerCase())
            .filter(Boolean)
        ),
      ],
    }
    const promise = honoClient.accounts
      .$post({ json })
      .then(throwIfNotOk)
      .then(() => {
        void queryClient.invalidateQueries({ queryKey: ['accounts'] })
        invalidateBalances(queryClient)
        setOpen(false)
      })

    toast.promise(promise, {
      loading: `${prompt}ing account...`,
      success: `${prompt}ed account`,
      error: (error: unknown) =>
        error instanceof Error
          ? error.message
          : `Failed to ${prompt.toLowerCase()} account`,
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          {...buttonProps}
          aria-label={
            buttonProps.size === 'icon'
              ? `${prompt} ${selectedAccount?.name ?? 'account'}`
              : undefined
          }
        >
          {buttonProps.size === 'icon' ? <Pencil /> : prompt}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{prompt} Account</DialogTitle>
          <DialogDescription>
            Track an onchain address or a manual offchain account.
          </DialogDescription>
        </DialogHeader>

        <form
          id="account"
          onSubmit={handleAddAccount}
          className="flex flex-col gap-4"
        >
          <input type="hidden" name="id" value={selectedAccount?.id ?? ''} />

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name" className="gap-1">
              Name{' '}
              <span className="text-muted-foreground text-xs leading-none">
                (leave blank if using ENS below)
              </span>
            </Label>
            <Input
              id="name"
              name="name"
              autoComplete="off"
              data-1p-ignore
              defaultValue={selectedAccount?.name}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="description">
              Description{' '}
              <span className="text-muted-foreground text-xs leading-none">
                (optional)
              </span>
            </Label>
            <Input
              id="description"
              name="description"
              autoComplete="off"
              defaultValue={selectedAccount?.description ?? ''}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tags">
              Tags{' '}
              <span className="text-muted-foreground text-xs leading-none">
                (comma-separated)
              </span>
            </Label>
            <Input
              id="tags"
              name="tags"
              placeholder="business, personal"
              autoComplete="off"
              defaultValue={selectedAccount?.tags.join(', ')}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="addressOrName">Address or ENS name</Label>
            <Input
              id="addressOrName"
              name="addressOrName"
              defaultValue={selectedAccount?.address ?? ''}
              disabled={!!selectedAccount?.id}
              autoComplete="off"
              data-1p-ignore
            />
          </div>
        </form>

        <DialogFooter>
          <Button type="submit" form="account">
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
