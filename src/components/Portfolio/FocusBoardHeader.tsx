import { memo } from 'react'

/**
 * Title of Focus Board and what it is for. Rendered by {@link FocusBoard} and
 * by the skeleton of the page.
 *
 * @example
 * <FocusBoardHeader />
 */
export const FocusBoardHeader = memo(function FocusBoardHeader() {
  return (
    <header>
      <h1 className="text-3xl font-bold">Focus Board</h1>
      <p className="text-muted-foreground mt-2">
        Aim for three in Now. Finish one before you start another.
      </p>
    </header>
  )
})
