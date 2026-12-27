'use client'

import { memo } from 'react'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { stages, type Stage } from '@/lib/portfolio/model'
import { cn } from '@/lib/utils'

interface StageSelectProps {
  /** What a screen reader calls it, e.g. `Stage of laststance/gitbox`. */
  label: string
  /** The chosen stage, `null` to show the placeholder. */
  stage: Stage | null
  /** Shown while no stage is chosen. */
  placeholder?: string
  className?: string
  /** `data-row-control` of a list that moves the focus between its rows. */
  'data-row-control'?: string
  onStageChange: (stage: Stage) => void
}

/**
 * The menu of the nine stages.
 *
 * It says that a stage stays in GitBox: `Archived` is also a setting of
 * GitHub, which no stage touches. Rendered by {@link RepositoryRow},
 * {@link RepositoryDetailsPanel} and the bar of {@link RepositoryInbox}.
 *
 * @example
 * <StageSelect label="Stage of laststance/gitbox" stage="Active" onStageChange={save} />
 */
export const StageSelect = memo(function StageSelect({
  label,
  stage,
  placeholder,
  className,
  'data-row-control': rowControl,
  onStageChange,
}: StageSelectProps) {
  return (
    <Select
      // '' shows the placeholder, and choosing a stage is always a change
      value={stage ?? ''}
      onValueChange={(chosen) => {
        const chosenStage = stages.find((known) => known === chosen)
        if (chosenStage) onStageChange(chosenStage)
      }}
    >
      <SelectTrigger
        aria-label={label}
        data-row-control={rowControl}
        className={cn('h-9 gap-2 pointer-coarse:h-11', className)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent
        onKeyDown={(event) => {
          // Enter picks the option. A row can leave with its new stage, and
          // the focus is on another control before the key has done its work:
          // the browser would press that one with it
          if (event.key === 'Enter') event.preventDefault()
        }}
      >
        {stages.map((known) => (
          <SelectItem key={known} value={known}>
            {known}
          </SelectItem>
        ))}
        <p className="text-muted-foreground border-border mt-1 border-t px-2 pt-2 pb-1 text-xs">
          Kept in GitBox. GitHub stays unchanged.
        </p>
      </SelectContent>
    </Select>
  )
})
