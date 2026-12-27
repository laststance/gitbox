/**
 * Unit Tests: CI and the last human commit on the three portfolio pages
 *
 * What a row of Repository Inbox, a card of Focus Board and a card of Project
 * Cockpit say about them, what the details and `Compare` say, and what is on
 * the page while GitHub has not answered or does not.
 *
 * @see src/components/Portfolio/CiFailingBadge.tsx
 * @see src/components/Portfolio/DefaultBranchTexts.tsx
 */

import { render, screen, within } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { CockpitCard } from '@/components/Portfolio/CockpitCard'
import { CompareTable } from '@/components/Portfolio/CompareTable'
import { FocusCard } from '@/components/Portfolio/FocusCard'
import { RepositoryDetailsPanel } from '@/components/Portfolio/RepositoryDetailsPanel'
import { RepositoryRow } from '@/components/Portfolio/RepositoryRow'
import { UncountedNotice } from '@/components/Portfolio/UncountedNotice'
import type { DefaultBranch, PortfolioRepository } from '@/lib/portfolio/model'
import { buildRepository } from '@/tests/unit/portfolio-repository'

/** CI fails, and only bots committed for eight months. The push is of yesterday. */
const FAILING_WITH_BOTS: DefaultBranch = {
  status: 'known',
  ci: 'failing',
  lastHumanCommit: {
    status: 'found',
    at: '2026-05-01T12:00:00Z',
    hoursAgo: 240 * 24,
  },
}
/** CI passes, and the last push is the last human commit. */
const PASSING: DefaultBranch = {
  status: 'known',
  ci: 'passing',
  lastHumanCommit: {
    status: 'found',
    at: '2026-12-26T12:00:00Z',
    hoursAgo: 24,
  },
}
const NO_HUMAN: DefaultBranch = {
  status: 'known',
  ci: 'none',
  lastHumanCommit: { status: 'not-found' },
}

const noop = (): void => undefined

const LISTS: [string, (repository: PortfolioRepository) => void][] = [
  [
    'a row of Repository Inbox',
    (repository) =>
      render(
        <ul>
          <RepositoryRow
            repository={repository}
            isSelected={false}
            onSelectedChange={noop}
            onStageChange={noop}
            onOpenDetails={noop}
          />
        </ul>,
      ),
  ],
  [
    'a card of Focus Board',
    (repository) =>
      render(
        <FocusCard
          repository={repository}
          isPicked={false}
          isCompareFull={false}
          onPickedChange={noop}
          onStageChange={noop}
          onOpenDetails={noop}
        />,
      ),
  ],
  [
    'a card of Project Cockpit',
    (repository) =>
      render(
        <ul>
          <CockpitCard
            repository={repository}
            isPicked={false}
            isCompareFull={false}
            onPickedChange={noop}
            onStageChange={noop}
            onOpenDetails={noop}
            onOpenNote={noop}
          />
        </ul>,
      ),
  ],
]

describe.each(LISTS)('%s', (_list, renderInList) => {
  test('says that CI fails, and that the push of yesterday is not by a person', () => {
    // Act
    renderInList(buildRepository({ defaultBranch: FAILING_WITH_BOTS }))

    // Assert
    expect(screen.getByText('CI failing')).toBeVisible()
    expect(screen.getByText('Pushed 1d ago')).toBeVisible()
    expect(screen.getByText('Human commit 8mo ago')).toBeVisible()
    expect(screen.getByText('Review')).toBeVisible()
  })

  test('says that none of the last ten commits is by a person', () => {
    // Act
    renderInList(buildRepository({ defaultBranch: NO_HUMAN }))

    // Assert
    expect(screen.getByText('No human commit in the last 10')).toBeVisible()
  })

  test('stays quiet when CI passes and the last push is by a person', () => {
    // Act
    renderInList(buildRepository({ defaultBranch: PASSING }))

    // Assert
    expect(screen.queryByText(/CI/)).toBeNull()
    expect(screen.queryByText(/[Hh]uman commit/)).toBeNull()
  })

  test.each<DefaultBranch>([
    { status: 'loading' },
    { status: 'unavailable' },
    { ...PASSING, status: 'known', ci: 'unavailable' },
  ])('claims nothing about CI without an answer: %o', (defaultBranch) => {
    // Act
    renderInList(buildRepository({ defaultBranch }))

    // Assert
    expect(screen.queryByText(/CI/)).toBeNull()
    expect(screen.queryByText('Clear')).toBeNull()
  })
})

describe('the details', () => {
  const renderDetails = (defaultBranch: DefaultBranch): void => {
    render(
      <RepositoryDetailsPanel
        repository={buildRepository({ defaultBranch })}
        saveChange={vi.fn()}
        onClose={noop}
        onReturnFocus={noop}
      />,
    )
  }

  test('list failing CI as a reason, once, and always say when a person committed', () => {
    // Act
    renderDetails(FAILING_WITH_BOTS)

    // Assert
    expect(
      within(screen.getByRole('list')).getByText('CI failing'),
    ).toBeVisible()
    expect(screen.getAllByText('CI failing')).toHaveLength(1)
    expect(screen.getByText('Human commit 8mo ago')).toBeVisible()
  })

  test.each<[string, DefaultBranch, string]>([
    ['CI passing', PASSING, 'Human commit 1d ago'],
    ['No CI', NO_HUMAN, 'No human commit in the last 10'],
    ['CI unavailable', { status: 'unavailable' }, 'Human commit unavailable'],
    [
      'CI pending',
      {
        status: 'known',
        ci: 'pending',
        lastHumanCommit: { status: 'no-commits' },
      },
      'No commits',
    ],
  ])(
    'say "%s" where a list says nothing',
    (ciText, defaultBranch, commitText) => {
      // Act
      renderDetails(defaultBranch)

      // Assert
      expect(screen.getByText(ciText)).toBeVisible()
      expect(screen.getByText(commitText)).toBeVisible()
    },
  )
})

test('Compare sets CI and the last human commit of each repository side by side', () => {
  // Act
  render(
    <CompareTable
      repositories={[
        buildRepository({ id: 1, name: 'nsx', defaultBranch: PASSING }),
        buildRepository({
          id: 2,
          name: 'gitbox',
          defaultBranch: FAILING_WITH_BOTS,
        }),
      ]}
    />,
  )

  // Assert
  expect(
    screen.getByRole('row', { name: 'CI passing CI failing' }),
  ).toBeVisible()
  expect(
    screen.getByRole('row', {
      name: 'Human commit 1d ago Human commit 8mo ago',
    }),
  ).toBeVisible()
})

describe('the notice about missing answers', () => {
  test('names the counts and CI apart, with one way to try again', () => {
    // Act
    render(
      <UncountedNotice
        repositories={[
          buildRepository({
            id: 1,
            openWork: { status: 'unavailable' },
            defaultBranch: { status: 'unavailable' },
          }),
          buildRepository({ id: 2, defaultBranch: { status: 'unavailable' } }),
        ]}
      />,
    )

    // Assert
    expect(screen.getByRole('status')).toHaveTextContent(
      'Counts unavailable for 1 repository. CI and last human commit unavailable for 2 repositories. Reload page',
    )
    expect(screen.getAllByRole('button', { name: 'Reload page' })).toHaveLength(
      1,
    )
  })

  test('is not there for checks the token may not read: a reload would not change that', () => {
    // Act
    render(
      <UncountedNotice
        repositories={[
          buildRepository({
            defaultBranch: {
              status: 'known',
              ci: 'unavailable',
              lastHumanCommit: {
                status: 'found',
                at: '2026-12-26T12:00:00Z',
                hoursAgo: 24,
              },
            },
          }),
        ]}
      />,
    )

    // Assert
    expect(screen.queryByRole('status')).toBeNull()
  })
})
