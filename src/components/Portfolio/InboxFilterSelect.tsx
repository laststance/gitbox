'use client'

import { ListFilter } from 'lucide-react'
import { memo } from 'react'

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  GITHUB_FILTERS,
  STAGE_FILTERS,
  type InboxFilterId,
} from '@/lib/portfolio/views'

interface InboxFilterSelectProps {
  filterId: InboxFilterId
  onFilterChange: (filterId: InboxFilterId) => void
}

/**
 * The menu of the filters: what GitHub says about a repository, or its stage.
 * Rendered by {@link RepositoryInbox}.
 *
 * @example
 * <InboxFilterSelect filterId="none" onFilterChange={filter} />
 */
export const InboxFilterSelect = memo(function InboxFilterSelect({
  filterId,
  onFilterChange,
}: InboxFilterSelectProps) {
  return (
    <Select
      value={filterId}
      onValueChange={(chosen) => {
        const chosenFilter = [...GITHUB_FILTERS, ...STAGE_FILTERS].find(
          ({ id }) => id === chosen,
        )
        onFilterChange(chosenFilter?.id ?? 'none')
      }}
    >
      <SelectTrigger
        aria-label="Filter"
        className="h-9 w-auto gap-2 pointer-coarse:h-11"
      >
        <ListFilter className="size-4 shrink-0 opacity-50" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">No filter</SelectItem>
        <SelectGroup>
          <SelectLabel>On GitHub</SelectLabel>
          {GITHUB_FILTERS.map(({ id, label }) => (
            <SelectItem key={id} value={id}>
              {label}
            </SelectItem>
          ))}
        </SelectGroup>
        <SelectGroup>
          <SelectLabel>Stage</SelectLabel>
          {STAGE_FILTERS.map(({ id, label }) => (
            <SelectItem key={id} value={id}>
              {label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
})
