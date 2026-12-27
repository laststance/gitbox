import { memo } from 'react'

import { PageHeader } from '@/components/Layout/PageHeader'

/**
 * Title of Focus Board and what it is for. Rendered by {@link FocusBoard} and
 * by the skeleton of the page.
 *
 * @example
 * <FocusBoardHeader />
 */
export const FocusBoardHeader = memo(function FocusBoardHeader() {
  return (
    <PageHeader
      title="Focus Board"
      description="Aim for three in Now. Finish one before you start another."
    />
  )
})
