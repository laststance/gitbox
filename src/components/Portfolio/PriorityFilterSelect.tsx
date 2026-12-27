'use client'

import { ListFilter } from 'lucide-react'
import { memo } from 'react'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { priorities, type Priority } from '@/lib/portfolio/model'

/** Radix keeps '' for "nothing chosen", so "all" needs a value of its own. */
const ALL = 'all'

interface PriorityFilterSelectProps {
  /** `null` lets every priority through. */
  priority: Priority | null
  onPriorityChange: (priority: Priority | null) => void
}

/**
 * The menu that narrows Focus Board to one priority. Rendered by
 * {@link FocusBoard}.
 *
 * @example
 * <PriorityFilterSelect priority={null} onPriorityChange={filter} />
 */
export const PriorityFilterSelect = memo(function PriorityFilterSelect({
  priority,
  onPriorityChange,
}: PriorityFilterSelectProps) {
  return (
    <Select
      value={priority ?? ALL}
      onValueChange={(chosen) =>
        onPriorityChange(priorities.find((known) => known === chosen) ?? null)
      }
    >
      <SelectTrigger
        aria-label="Filter"
        className="h-9 w-auto gap-2 text-left @max-lg:flex-auto pointer-coarse:h-11"
      >
        <ListFilter
          className="size-4 shrink-0 opacity-50 @max-lg:hidden"
          aria-hidden
        />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All priorities</SelectItem>
        {priorities.map((known) => (
          <SelectItem key={known} value={known}>
            {known} priority
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
})
