import { useMemo } from 'react'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select'

type Props = {
  accounts: { tags: string[] }[] | undefined
  label: string
  value: string | null
  onChange: (tag: string | null) => void
}

// The API accepts "all" as a tag, but excludes asterisks.
const allTags = '*'

export function TagFilter({ accounts, label, value, onChange }: Props) {
  const tags = useMemo(
    () =>
      [...new Set(accounts?.flatMap((account) => account.tags) ?? [])].sort(),
    [accounts]
  )

  return (
    <Select
      value={value ?? allTags}
      onValueChange={(tag) => onChange(tag === allTags ? null : tag)}
    >
      <SelectTrigger className="w-44" aria-label={label}>
        <SelectValue placeholder="Filter by tag" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={allTags}>All tags</SelectItem>
        {tags.map((tag) => (
          <SelectItem key={tag} value={tag}>
            {tag}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
