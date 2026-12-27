'use client'

import { memo } from 'react'

import { Button } from '@/components/ui/button'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import { reloadPage } from '@/lib/utils/reload-page'

/**
 * Says for how many repositories GitHub did not give the open issues and pull
 * requests, and offers another try. Nothing while each one has its counts.
 *
 * Rendered by {@link RepositoryInbox}, {@link FocusBoard} and
 * {@link ProjectCockpit}.
 *
 * @example
 * <UncountedNotice repositories={repositories} />
 */
export const UncountedNotice = memo(function UncountedNotice({
  repositories,
}: {
  repositories: readonly PortfolioRepository[]
}) {
  const uncountedCount = repositories.filter(
    ({ openWork }) => openWork.status === 'unavailable',
  ).length
  if (uncountedCount === 0) return null

  return (
    <p role="status" className="text-muted-foreground mb-4 text-sm">
      Counts unavailable for {uncountedCount.toLocaleString('en-US')}{' '}
      {uncountedCount === 1 ? 'repository' : 'repositories'}.{' '}
      <Button
        variant="link"
        className="h-auto p-0 pointer-coarse:h-11"
        onClick={reloadPage}
      >
        Reload page
      </Button>
    </p>
  )
})
