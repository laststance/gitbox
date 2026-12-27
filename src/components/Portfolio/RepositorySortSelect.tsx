'use client'

import { ArrowUpDown } from 'lucide-react'
import { memo } from 'react'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { REPOSITORY_SORTS, type RepositorySortId } from '@/lib/portfolio/search'

interface RepositorySortSelectProps {
  sortId: RepositorySortId
  onSortChange: (sortId: RepositorySortId) => void
}

/**
 * The menu of the sort orders. Rendered by {@link RepositoryInbox} beside
 * {@link RepositorySearchField}.
 *
 * @example
 * <RepositorySortSelect sortId="name" onSortChange={sort} />
 */
export const RepositorySortSelect = memo(function RepositorySortSelect({
  sortId,
  onSortChange,
}: RepositorySortSelectProps) {
  return (
    <Select
      value={sortId}
      onValueChange={(chosen) => {
        const chosenSort = REPOSITORY_SORTS.find(({ id }) => id === chosen)
        if (chosenSort) onSortChange(chosenSort.id)
      }}
    >
      <SelectTrigger
        aria-label="Sort"
        className="h-9 w-auto gap-2 pointer-coarse:h-11"
      >
        <ArrowUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {REPOSITORY_SORTS.map(({ id, label }) => (
          <SelectItem key={id} value={id}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
})
