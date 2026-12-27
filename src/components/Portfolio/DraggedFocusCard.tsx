'use client'

import { DragOverlay, useDndContext } from '@dnd-kit/core'
import { GripVertical } from 'lucide-react'
import { memo } from 'react'

import { FocusCard, type FocusCardProps } from './FocusCard'

interface DraggedFocusCardProps extends Omit<
  FocusCardProps,
  'repository' | 'isPicked'
> {
  repositories: readonly FocusCardProps['repository'][]
  /** GitHub's ids of what is picked for `Compare`. */
  pickedIds: readonly number[]
}

/**
 * The copy of a card that follows the pointer.
 *
 * What is dragged is asked from dnd-kit and not kept a second time: it can
 * end a drag without calling a handler. Rendered by {@link FocusBoard},
 * outside the element that asks for its own width: a fixed element inside
 * that one would not be placed by the window.
 *
 * @example
 * <DraggedFocusCard repositories={repositories} pickedIds={[]} {...cardProps} />
 */
export const DraggedFocusCard = memo(function DraggedFocusCard({
  repositories,
  pickedIds,
  ...cardProps
}: DraggedFocusCardProps) {
  const { active } = useDndContext()
  const repository = repositories.find(({ id }) => id === active?.id)

  return (
    <DragOverlay
      zIndex={30}
      // dnd-kit scrolls to where the card went before it moves the copy there.
      // Whoever sorts the cards far down in Later would lose their place
      dropAnimation={null}
    >
      {repository && (
        // inert: a picture of the card. Its buttons are not a second set
        <div inert aria-hidden className="relative rounded-lg shadow-xl">
          <span className="absolute top-2 right-2 z-10 flex size-8 items-center justify-center">
            <GripVertical className="size-4" />
          </span>
          <FocusCard
            {...cardProps}
            repository={repository}
            isPicked={pickedIds.includes(repository.id)}
          />
        </div>
      )}
    </DragOverlay>
  )
})
