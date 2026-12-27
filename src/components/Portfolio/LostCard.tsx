'use client'

import Link from 'next/link'
import { memo } from 'react'

import { Button } from '@/components/ui/button'
import { LINK_TEXT_CLASS } from '@/lib/constants/link-text'
import type { PortfolioCard } from '@/lib/portfolio/model'
import { cn } from '@/lib/utils'
import { linkedCardHref } from '@/lib/utils/linked-card'

import { COCKPIT_CARD_CLASS } from './CockpitLayout'

interface LostCardProps {
  card: PortfolioCard
  /** Opens the note dialog. Gets the pressed button, which takes the focus back. */
  onOpenNote: (cardId: string, opener: HTMLElement) => void
}

/**
 * A card whose repository GitHub does not return: it was deleted, the user
 * lost access, or GitHub gave no answer.
 *
 * It says so and leads to the card and its note, which are still here.
 * Nothing else is known, so there is no stage, no health and no link to
 * GitHub. Rendered by {@link ProjectCockpit} in the view All cards.
 *
 * @example
 * <LostCard card={card} onOpenNote={openNote} />
 */
export const LostCard = memo(function LostCard({
  card,
  onOpenNote,
}: LostCardProps) {
  const fullName = `${card.owner}/${card.name}`

  return (
    <li className={COCKPIT_CARD_CLASS}>
      <h2 className="wrap-anywhere">
        <span className="text-muted-foreground">{card.owner}/</span>
        <span className="font-medium">{card.name}</span>
      </h2>
      <p className="text-muted-foreground">
        GitHub does not return this repository. It may be deleted, or you may
        have no access to it any more.
      </p>
      <p>
        On board{' '}
        <Link
          href={linkedCardHref(card.boardId, card.id)}
          className={cn(
            LINK_TEXT_CLASS,
            'focus-visible:ring-ring rounded-sm wrap-anywhere underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none',
          )}
        >
          {card.boardName}
        </Link>
      </p>
      <Button
        variant="outline"
        size="sm"
        className="mt-auto self-start pointer-coarse:h-11"
        onClick={(event) => onOpenNote(card.id, event.currentTarget)}
      >
        Edit Note &amp; Links<span className="sr-only"> of {fullName}</span>
      </Button>
    </li>
  )
})
