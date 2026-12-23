'use client'

import { memo } from 'react'

import { useMounted } from '@/hooks/use-mounted'

/**
 * How {@link LocalDate} spells a date: `medium` is Jan 31, 2024, `long` is
 * January 31, 2024. Each has the year: leaving out the current one would need
 * the server and the browser to agree on which that is.
 */
type LocalDateStyle = 'medium' | 'long'

const DATE_STYLE_OPTIONS = {
  medium: { year: 'numeric', month: 'short', day: 'numeric' },
  long: { year: 'numeric', month: 'long', day: 'numeric' },
} as const satisfies Record<LocalDateStyle, Intl.DateTimeFormatOptions>

interface LocalDateProps {
  /** The moment to show, as the database returns it (ISO 8601 with an offset) */
  isoDate: string
  /** How the date is spelled */
  dateStyle: LocalDateStyle
}

/**
 * A date in the user's time zone that renders the same on the server and in the browser.
 *
 * The server renders a page in its own time zone (UTC on Vercel), the browser
 * in the user's. A date formatted in both places differed for anything made
 * between the two midnights, and React threw the server's markup away (error
 * #418 on /boards, seen on production for a board made at 22:59 UTC). Until
 * the page has hydrated, both sides spell the date in UTC; then the browser
 * spells it where the user is. Used by {@link BoardSummaryLine} for the day a
 * board last changed or was made, by {@link AccountClient} for the day the account was linked and by
 * {@link V1Block} for the day a repository was marked v1 done.
 *
 * @param isoDate - The moment to show.
 * @param dateStyle - `medium` or `long`.
 * @returns A `time` element whose text is the date in the browser's time zone
 *   once the page has hydrated, and in UTC before.
 *
 * @example
 * ```tsx
 * // In Los Angeles, after hydration: Dec 31, 2023 (the server sent Jan 1, 2024)
 * <LocalDate isoDate="2024-01-01T00:00:00+00:00" dateStyle="medium" />
 * ```
 */
export const LocalDate = memo(function LocalDate({
  isoDate,
  dateStyle,
}: LocalDateProps) {
  const isMounted = useMounted()
  // The server and the hydrating browser agree on UTC, whatever their zones
  const timeZone = isMounted ? undefined : 'UTC'

  return (
    <time dateTime={isoDate}>
      {new Date(isoDate).toLocaleDateString('en-US', {
        ...DATE_STYLE_OPTIONS[dateStyle],
        timeZone,
      })}
    </time>
  )
})
