'use client'

import { memo, type ReactNode } from 'react'

import { describeLastPush } from '@/lib/portfolio/health'
import type { PortfolioRepository } from '@/lib/portfolio/model'

import { CiText, LastHumanCommitText } from './DefaultBranchTexts'
import { OpenWorkText } from './OpenWorkText'
import { RepositoryHealth } from './RepositoryHealth'

/** What is compared, top to bottom. */
const COMPARED: readonly {
  label: string
  render: (repository: PortfolioRepository) => ReactNode
}[] = [
  { label: 'Stage', render: ({ stage }) => stage },
  { label: 'Priority', render: ({ priority }) => priority },
  {
    label: 'Next action',
    render: ({ nextAction }) => nextAction || 'No next action',
  },
  {
    label: 'Health',
    render: (repository) => <RepositoryHealth repository={repository} />,
  },
  {
    label: 'Last push',
    render: ({ lastPush }) => describeLastPush(lastPush),
  },
  {
    label: 'Last human commit',
    render: ({ defaultBranch }) => (
      <LastHumanCommitText defaultBranch={defaultBranch} />
    ),
  },
  {
    label: 'CI',
    render: ({ defaultBranch }) => <CiText defaultBranch={defaultBranch} />,
  },
  {
    label: 'Open issues and PRs',
    render: ({ openWork }) => <OpenWorkText openWork={openWork} />,
  },
  { label: 'v1 plan', render: describeV1Steps },
]

/**
 * Two or three repositories side by side, with the values their cards show.
 *
 * One column for each repository. What a line is about stands above its
 * values and not in a column of its own: three columns are what a phone has
 * room for. Rendered by {@link CompareBar}.
 *
 * @example
 * <CompareTable repositories={[gitbox, nsx]} />
 */
export const CompareTable = memo(function CompareTable({
  repositories,
}: {
  repositories: readonly PortfolioRepository[]
}) {
  return (
    <table className="w-full table-fixed text-left text-sm">
      <thead>
        <tr>
          {repositories.map(({ id, owner, name }) => (
            <th
              key={id}
              scope="col"
              className="pr-3 pb-4 align-top text-base font-medium last:pr-0"
            >
              <span className="text-muted-foreground block text-xs font-normal">
                {owner}/
              </span>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      {COMPARED.map(({ label, render }) => (
        <tbody key={label} className="border-t">
          <tr>
            <th
              scope="rowgroup"
              colSpan={repositories.length}
              className="text-muted-foreground pt-3 text-xs font-normal"
            >
              {label}
            </th>
          </tr>
          <tr>
            {repositories.map((repository) => (
              <td
                key={repository.id}
                // Three columns on a phone: a value that stays on one line
                // elsewhere (`12 issues · 3 PRs`) breaks here
                className="pt-1 pr-3 pb-3 align-top *:whitespace-normal last:pr-0"
              >
                {render(repository)}
              </td>
            ))}
          </tr>
        </tbody>
      ))}
    </table>
  )
})

/** `2 of 3 steps done`, or why there is nothing to count. */
function describeV1Steps({ cards, v1Plan }: PortfolioRepository): string {
  // Without a card the plan is not read: "No v1 plan" could be wrong
  if (cards.length === 0) return 'On no board'
  if (!v1Plan) return 'No v1 plan'
  const { steps } = v1Plan
  if (steps.length === 0) return 'No steps'
  const doneCount = steps.filter(({ done }) => done).length
  return `${doneCount} of ${steps.length} ${steps.length === 1 ? 'step' : 'steps'} done`
}
