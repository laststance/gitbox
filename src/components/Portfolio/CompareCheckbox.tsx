'use client'

import { memo } from 'react'

import { Checkbox } from '@/components/ui/checkbox'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import { cn } from '@/lib/utils'

import { CHECKBOX_FOCUS_CLASS } from './repository-row-layout'

interface CompareCheckboxProps {
  repository: Pick<PortfolioRepository, 'id' | 'fullName'>
  isPicked: boolean
  /** `isFull` of {@link useCompare}: only what is picked can be changed then. */
  isFull: boolean
  /** `setPicked` of {@link useCompare}. */
  onPickedChange: (repositoryId: number, isPicked: boolean) => void
}

/**
 * The box on a card that picks its repository for `Compare`.
 *
 * {@link CompareBar} says how many are picked and opens the comparison. It
 * finds this box by `data-compare-id`, and {@link useFocusFollowsCard} by
 * `data-card-control`. Rendered by {@link FocusCard}.
 *
 * @example
 * <CompareCheckbox
 *   repository={repository}
 *   isPicked={picked.includes(repository)}
 *   isFull={isFull}
 *   onPickedChange={setPicked}
 * />
 */
export const CompareCheckbox = memo(function CompareCheckbox({
  repository,
  isPicked,
  isFull,
  onPickedChange,
}: CompareCheckboxProps) {
  const isDisabled = isFull && !isPicked

  return (
    <label
      className={cn(
        'flex min-h-8 items-center gap-2 text-xs pointer-coarse:min-h-11',
        isDisabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
      )}
    >
      <Checkbox
        data-compare-id={repository.id}
        data-card-control="compare"
        aria-label={`Compare ${repository.fullName}`}
        checked={isPicked}
        disabled={isDisabled}
        // The label dims both
        className={cn(
          CHECKBOX_FOCUS_CLASS,
          'focus-visible:ring-link disabled:opacity-100',
        )}
        onCheckedChange={(checked) =>
          onPickedChange(repository.id, checked === true)
        }
      />
      Compare
    </label>
  )
})
