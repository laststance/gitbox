import { memo } from 'react'

import {
  describeWeeks,
  mergeWeeks,
  type WeekState,
} from '@/lib/portfolio/vigil'
import { cn } from '@/lib/utils'

/**
 * How a week is drawn. The height tells the states apart, for whoever cannot
 * tell the colors; `vigil-contrast.test.ts` holds each at 3:1 on a row. Not
 * `--success`: that says a save went through, and no theme gives it a color of
 * its own.
 */
const WEEK_CLASS: Record<WeekState, string> = {
  active: 'h-3 bg-link',
  bot: 'h-1.5 bg-warning',
  none: 'h-0.5 bg-muted-foreground',
  unread: 'h-0.5',
}

/**
 * The last 13 weeks of a repository in one line, this week at the right:
 * where somebody worked, and where only bots did.
 *
 * Rendered by {@link VigilRow}.
 *
 * @example
 * <WeekBand weeks={['none', 'active', 'bot', …]} />
 */
export const WeekBand = memo(function WeekBand({
  weeks,
  className,
}: {
  /** One state a week, the oldest first. */
  weeks: readonly WeekState[]
  className?: string
}) {
  return (
    <div
      role="img"
      aria-label={describeWeeks(weeks)}
      className={cn('flex h-3 w-32 items-end', className)}
    >
      {mergeWeeks(weeks).map(({ state, weekCount }, index) => (
        <span
          // The pieces have no name, and their order is what they say
          key={index}
          data-week-state={state}
          className={cn('basis-0', WEEK_CLASS[state])}
          style={{ flexGrow: weekCount }}
        />
      ))}
    </div>
  )
})
