'use client'

import { memo } from 'react'

import { Button } from '@/components/ui/button'
import type { PortfolioRepository } from '@/lib/portfolio/model'
import { reloadPage } from '@/lib/utils/reload-page'

/**
 * Says for how many repositories GitHub did not give the open issues and pull
 * requests, or CI and the last human commit, and offers another try. Nothing
 * while each one has both.
 *
 * A repository of which only the checks are missing is not in it: most often
 * the token may not read them, and a reload would not change that. The details
 * say "CI unavailable".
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
  const missing = [
    {
      subject: 'Counts',
      repositoryCount: repositories.filter(
        ({ openWork }) => openWork.status === 'unavailable',
      ).length,
    },
    {
      subject: 'CI and last human commit',
      repositoryCount: repositories.filter(
        ({ defaultBranch }) => defaultBranch.status === 'unavailable',
      ).length,
    },
  ].filter(({ repositoryCount }) => repositoryCount > 0)
  if (missing.length === 0) return null

  return (
    <p role="status" className="text-muted-foreground mb-4 text-sm">
      {missing.map(({ subject, repositoryCount }) => (
        <span key={subject}>
          {subject} unavailable for {repositoryCount.toLocaleString('en-US')}{' '}
          {repositoryCount === 1 ? 'repository' : 'repositories'}.{' '}
        </span>
      ))}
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
