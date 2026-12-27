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

/** Smaller and calmer than the options: a heading cannot be picked. */
const HEADING_CLASS = 'text-muted-foreground pt-3 pl-2 text-xs font-medium'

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
        // Beside the search from 32rem on, in a row of their own below: there
        // the two share the width, and the words need the room of the icon
        className="h-9 w-auto gap-2 text-left @max-lg:flex-auto pointer-coarse:h-11"
      >
        <ListFilter
          className="size-4 shrink-0 opacity-50 @max-lg:hidden"
          aria-hidden
        />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">No filter</SelectItem>
        <SelectGroup>
          <SelectLabel className={HEADING_CLASS}>On GitHub</SelectLabel>
          {GITHUB_FILTERS.map(({ id, label }) => (
            <SelectItem key={id} value={id}>
              {label}
            </SelectItem>
          ))}
        </SelectGroup>
        <SelectGroup>
          <SelectLabel className={HEADING_CLASS}>Stage</SelectLabel>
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
