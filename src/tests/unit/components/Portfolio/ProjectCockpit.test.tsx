/**
 * Component Tests: Project Cockpit
 *
 * The cards, the views, the details with the services, and the note dialog
 * over them, with the Server Actions replaced. The dialog itself is replaced
 * by a small one: the editor is tested on its own, and what only a browser
 * can show (two dialogs over each other, layout, a reload) is in
 * e2e/logged-in/project-cockpit.spec.ts.
 *
 * @see src/components/Portfolio/ProjectCockpit.tsx
 */

import { configureStore } from '@reduxjs/toolkit'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { toast } from 'sonner'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import type { NoteModal } from '@/components/Modals/NoteModal'
import { ProjectCockpit } from '@/components/Portfolio/ProjectCockpit'
import type { CustomLinkType } from '@/components/Portfolio/useRepositoryNote'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  getProjectInfo,
  upsertProjectInfo,
  type ProjectLink,
} from '@/lib/actions/project-info'
import { saveRepositoryPortfolio } from '@/lib/actions/repository-portfolio'
import { getUserPresets } from '@/lib/actions/user-presets'
import type { SidebarPageId } from '@/lib/constants/sidebar-pages'
import type { V1Plan } from '@/lib/models/domain'
import type {
  DefaultBranchById,
  OpenWorkById,
} from '@/lib/portfolio/load-portfolio'
import type { PortfolioCard, PortfolioRepository } from '@/lib/portfolio/model'
import draftReducer from '@/lib/redux/slices/draftSlice'
import portfolioReducer from '@/lib/redux/slices/portfolioSlice'
import { toUserLinkPresetId } from '@/lib/types/brands'
import {
  buildRepository,
  toDefaultBranches,
} from '@/tests/unit/portfolio-repository'

import { pagesTurnedOff } from '../../pages-turned-off'

/** What the replaced dialog saves. A test sets it before it presses Save. */
const typed = vi.hoisted(() => ({
  text: '',
  links: [] as { type: string; url: string }[],
  /** What the dialog was told: it keeps the typed text as a draft or not. */
  outcome: '',
}))

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn() } }))

vi.mock('@/components/Modals/NoteModal', () => ({
  NoteModal: ({
    isOpen,
    cardTitle,
    initialNote,
    initialLinks,
    savedAt,
    onClose,
    onSave,
    onReturnFocus,
  }: Parameters<typeof NoteModal>[0]) => (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onReturnFocus?.()
        }}
      >
        <DialogTitle>Project Note of {cardTitle}</DialogTitle>
        <DialogDescription>
          {`Opened with ${initialNote || 'nothing'}, ${initialLinks.length} links, saved ${savedAt ?? 'never'}`}
        </DialogDescription>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            // As when the user closes it while it saves
            onClose()
            void onSave(
              JSON.stringify([{ type: 'p', children: [{ text: typed.text }] }]),
              typed.links,
            ).then(
              () => {
                typed.outcome = 'saved'
              },
              () => {
                typed.outcome = 'refused'
              },
            )
          }}
        >
          Save Note
        </button>
      </DialogContent>
    </Dialog>
  ),
}))
vi.mock('@/lib/actions/project-info', () => ({
  getProjectInfo: vi.fn(),
  upsertProjectInfo: vi.fn(),
}))
vi.mock('@/lib/actions/repository-portfolio', () => ({
  saveRepositoryPortfolio: vi.fn(),
}))
vi.mock('@/lib/actions/user-presets', () => ({ getUserPresets: vi.fn() }))
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => router,
  unstable_isUnrecognizedActionError: () => false,
}))
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  },
}))
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

const LOADED_AT = 1_798_380_000_000

function buildCard(name: string): PortfolioCard {
  return {
    id: `card-${name}`,
    boardId: 'board-1',
    boardName: 'Work',
    owner: 'laststance',
    name,
  }
}

/** A repository on the board Work. */
function buildOnBoard(
  overrides: Partial<PortfolioRepository> & { id: number; name: string },
): PortfolioRepository {
  return buildRepository({ cards: [buildCard(overrides.name)], ...overrides })
}

function renderCockpit(
  repositories: PortfolioRepository[],
  {
    address = '/cockpit',
    openWorkById = Promise.resolve(toCounts(repositories)),
    defaultBranchById = Promise.resolve(toDefaultBranches(repositories)),
    cardsWithoutRepository = [],
    customLinkTypes = [],
    offPageIds = [],
  }: {
    offPageIds?: SidebarPageId[]
    address?: string
    openWorkById?: Promise<OpenWorkById>
    defaultBranchById?: Promise<DefaultBranchById>
    cardsWithoutRepository?: PortfolioCard[]
    customLinkTypes?: CustomLinkType[]
  } = {},
): { user: UserEvent } {
  window.history.replaceState(null, '', address)
  render(
    <Provider
      store={configureStore({
        reducer: { portfolio: portfolioReducer, draft: draftReducer },
      })}
    >
      <ProjectCockpit
        portfolio={{
          repositories,
          openWorkById,
          defaultBranchById,
          loadedAt: LOADED_AT,
        }}
        cardsWithoutRepository={cardsWithoutRepository}
        customLinkTypes={customLinkTypes}
        userId="user-1"
      />
    </Provider>,
    { wrapper: pagesTurnedOff(...offPageIds) },
  )
  return { user: userEvent.setup() }
}

function toCounts(repositories: PortfolioRepository[]): OpenWorkById {
  return Object.fromEntries(
    repositories.flatMap(({ id, openWork, lastPush }) =>
      openWork.status === 'known' ? [[id, { openWork, lastPush }]] : [],
    ),
  )
}

const cardNames = (): (string | null)[] =>
  screen
    .queryAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent)

const details = (): HTMLElement =>
  screen.getByRole('dialog', { name: 'laststance/gitbox' })

/** The links or the button beside the name of a group. */
const servicesOf = (group: string): HTMLElement => {
  const name = within(details()).getByText(group, { selector: 'dt' })
  return name.nextElementSibling as HTMLElement
}

/**
 * A save without an answer until the test gives it. The test has to: the next
 * note of the same card waits for it, also in another test.
 */
function holdNextSave(): () => Promise<void> {
  const answer =
    Promise.withResolvers<Awaited<ReturnType<typeof upsertProjectInfo>>>()
  vi.mocked(upsertProjectInfo).mockReturnValueOnce(answer.promise)
  return async (): Promise<void> =>
    act(async () => answer.resolve(storedAs(typed.text, typed.links)))
}

/** The answer to a save: the note and the links as they are stored. */
function storedAs(
  text: string,
  links: ProjectLink[],
): Awaited<ReturnType<typeof upsertProjectInfo>> {
  return {
    success: true,
    data: {
      outcome: 'stored',
      note: JSON.stringify([{ type: 'p', children: [{ text }] }]),
      links,
      savedAt: LOADED_AT + 1,
    },
  }
}

/** Presses a button that opens the note dialog, and waits for it. */
async function openNoteWith(
  user: UserEvent,
  button: HTMLElement,
): Promise<HTMLElement> {
  await user.click(button)
  return screen.findByRole('dialog', {
    name: 'Project Note of laststance/gitbox',
  })
}

describe('Project Cockpit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    typed.text = 'Renew the domain'
    typed.links = []
    typed.outcome = ''
    vi.mocked(getProjectInfo).mockResolvedValue({ success: true, data: null })
    vi.mocked(upsertProjectInfo).mockImplementation(async () =>
      storedAs(typed.text, typed.links),
    )
    vi.mocked(saveRepositoryPortfolio).mockImplementation(
      async (_ids, change) => ({
        success: true,
        data: { change, savedAt: LOADED_AT + 1 },
      }),
    )
  })

  describe('the views', () => {
    const active = buildOnBoard({ id: 1, name: 'gitbox', stage: 'Active' })
    const waiting = buildOnBoard({ id: 2, name: 'nsx', stage: 'Waiting' })
    const inInbox = buildOnBoard({ id: 3, name: 'corelive' })

    test('the page opens on Active and counts each view', async () => {
      // Act
      renderCockpit([active, waiting, inInbox])

      // Assert
      expect(cardNames()).toEqual(['laststance/gitbox', 'laststance/nsx'])
      expect(screen.getByRole('button', { name: 'Active 2' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(
        await screen.findByRole('button', { name: 'Needs attention 2' }),
      ).toBeVisible()
      expect(screen.getByRole('button', { name: 'All cards 3' })).toBeVisible()
    })

    test('the page opens on All cards when nothing is active', () => {
      // Act
      renderCockpit([inInbox])

      // Assert
      expect(cardNames()).toEqual(['laststance/corelive'])
      expect(
        screen.getByRole('button', { name: 'All cards 1' }),
      ).toHaveAttribute('aria-pressed', 'true')
    })

    test('finishing the last active repository leaves the view, not the page, and the focus stays in reach', async () => {
      // Arrange
      const { user } = renderCockpit([active, inInbox])

      // Act
      await user.click(
        screen.getByRole('combobox', { name: 'Stage of laststance/gitbox' }),
      )
      await user.click(await screen.findByRole('option', { name: 'Done' }))

      // Assert
      expect(
        screen.getByText(
          'Nothing is active. A repository in Active, Polish, Waiting or Maintenance is here.',
        ),
      ).toBeVisible()
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Active 0' })).toHaveFocus(),
      )
    })

    test('a card that leaves the view gives the focus to the one that takes its place', async () => {
      // Arrange
      const { user } = renderCockpit([active, waiting])

      // Act
      await user.click(
        screen.getByRole('combobox', { name: 'Stage of laststance/gitbox' }),
      )
      await user.click(await screen.findByRole('option', { name: 'Paused' }))

      // Assert
      expect(cardNames()).toEqual(['laststance/nsx'])
      await waitFor(() =>
        expect(
          screen.getByRole('combobox', { name: 'Stage of laststance/nsx' }),
        ).toHaveFocus(),
      )
    })

    test('Needs attention waits for the counts and does not guess', async () => {
      // Arrange
      const counts = Promise.withResolvers<OpenWorkById>()
      renderCockpit([active], {
        address: '/cockpit?view=needs-attention',
        openWorkById: counts.promise,
      })
      expect(cardNames()).toEqual([])
      expect(
        screen.getByText('Loading counts…', { selector: '[role=status]' }),
      ).toBeInTheDocument()

      // Act
      await act(async () => counts.resolve(toCounts([active])))

      // Assert
      expect(cardNames()).toEqual(['laststance/gitbox'])
    })

    test('Needs attention has a repository for its failing CI alone, once GitHub has said so', async () => {
      // Arrange
      const branches = Promise.withResolvers<DefaultBranchById>()
      const failing = buildOnBoard({
        id: 4,
        name: 'zod',
        defaultBranch: {
          status: 'known',
          ci: 'failing',
          lastHumanCommit: {
            status: 'found',
            at: '2026-12-26T12:00:00Z',
            hoursAgo: 24,
          },
        },
      })
      renderCockpit([failing, inInbox], {
        address: '/cockpit?view=needs-attention',
        defaultBranchById: branches.promise,
      })
      await act(async () => undefined)
      const namesWhileWaiting = cardNames()

      // Act
      await act(async () =>
        branches.resolve(toDefaultBranches([failing, inInbox])),
      )

      // Assert
      expect(namesWhileWaiting).toEqual([])
      expect(cardNames()).toEqual(['laststance/zod'])
    })

    test('a search finds a next action, and a view that shows nothing leads to all cards', async () => {
      // Arrange
      const { user } = renderCockpit([
        { ...active, nextAction: 'Publish the guide' },
        waiting,
        inInbox,
      ])

      // Act, Assert
      await user.type(screen.getByRole('searchbox'), 'publish guide')
      expect(cardNames()).toEqual(['laststance/gitbox'])

      await user.type(screen.getByRole('searchbox'), ' nothing')
      expect(screen.getByText('No card matches.')).toBeVisible()

      await user.click(screen.getByRole('button', { name: 'Show all cards' }))
      expect(cardNames()).toHaveLength(3)
    })

    test('without a card on any board the page leads to the boards', () => {
      // Act
      renderCockpit([])

      // Assert
      expect(
        screen.getByRole('link', { name: 'Open your boards' }),
      ).toHaveAttribute('href', '/boards')
    })
  })

  describe('a card whose repository GitHub does not return', () => {
    const lost = buildCard('deleted')

    test('stands in All cards, is counted there, and leads to its board', () => {
      // Act
      renderCockpit([buildOnBoard({ id: 1, name: 'gitbox' })], {
        cardsWithoutRepository: [lost],
      })

      // Assert
      expect(screen.getByRole('button', { name: 'All cards 2' })).toBeVisible()
      expect(cardNames()).toEqual(['laststance/gitbox', 'laststance/deleted'])
      expect(screen.getByRole('link', { name: 'Work' })).toHaveAttribute(
        'href',
        '/board/board-1?card=card-deleted',
      )
    })

    test('its note can still be opened', async () => {
      // Arrange
      const { user } = renderCockpit([], { cardsWithoutRepository: [lost] })

      // Act
      await user.click(
        screen.getByRole('button', {
          name: 'Edit Note & Links of laststance/deleted',
        }),
      )

      // Assert
      expect(
        await screen.findByRole('dialog', {
          name: 'Project Note of laststance/deleted',
        }),
      ).toBeVisible()
      expect(getProjectInfo).toHaveBeenCalledExactlyOnceWith('card-deleted')
    })
  })

  describe('the card of a repository', () => {
    const plan: V1Plan = {
      definition: 'A user can sign in.',
      steps: [
        { text: 'README.md exists', done: true },
        { text: 'The guide is online', done: false },
      ],
      proofUrl: null,
      releaseUrl: null,
      approvedAt: '2026-12-20T00:00:00Z',
      doneAt: null,
    }

    test('Deploy opens the deployment link, else the website, else a deployment can be added', () => {
      // Act
      renderCockpit(
        [
          buildOnBoard({
            id: 1,
            name: 'with-link',
            links: [{ type: 'vercel', url: 'https://with-link.vercel.app/' }],
            websiteUrl: 'https://laststance.io/',
          }),
          buildOnBoard({
            id: 2,
            name: 'with-website',
            websiteUrl: 'https://laststance.io/',
          }),
          buildOnBoard({ id: 3, name: 'with-neither' }),
        ],
        { address: '/cockpit?view=all' },
      )

      // Assert
      expect(
        screen.getByRole('link', { name: 'Deploy of laststance/with-link' }),
      ).toHaveAttribute('href', 'https://with-link.vercel.app/')
      expect(
        screen.getByRole('link', { name: 'Deploy of laststance/with-website' }),
      ).toHaveAttribute('href', 'https://laststance.io/')
      expect(
        screen.getByRole('button', {
          name: 'Add deploy of laststance/with-neither',
        }),
      ).toBeVisible()
    })

    test('shows the steps of the v1 plan, and only its state when it is done', () => {
      // Act
      renderCockpit(
        [
          buildOnBoard({ id: 1, name: 'gitbox', v1Plan: plan }),
          buildOnBoard({
            id: 2,
            name: 'nsx',
            v1Plan: {
              ...plan,
              definition: 'It is done.',
              steps: [{ text: 'It ships', done: true }],
              doneAt: '2026-12-21T00:00:00Z',
            },
          }),
        ],
        { address: '/cockpit?view=all' },
      )

      // Assert
      expect(screen.getByText('v1 · 1 left')).toBeVisible()
      expect(screen.getByText('The guide is online')).toBeVisible()
      expect(screen.getByText('v1 · Done')).toBeVisible()
      expect(screen.queryByText('It ships')).not.toBeInTheDocument()
    })

    test('Set next action opens the details at the field, and gives the focus back', async () => {
      // Arrange
      const { user } = renderCockpit([
        buildOnBoard({ id: 1, name: 'gitbox', stage: 'Active' }),
      ])
      const opener = screen.getByRole('button', {
        name: 'Set next action of laststance/gitbox',
      })

      // Act, Assert
      await user.click(opener)
      expect(within(details()).getByLabelText('Next action')).toHaveFocus()

      await user.keyboard('{Escape}')
      await waitFor(() => expect(opener).toHaveFocus())
    })
  })

  describe('the details', () => {
    test('each service stands in its group, one of the user in Other with its label', () => {
      // Act
      renderCockpit(
        [
          buildOnBoard({
            id: 1,
            name: 'gitbox',
            note: 'Ask about the license',
            links: [
              { type: 'vercel', url: 'https://gitbox.vercel.app/' },
              { type: 'supabase', url: 'https://supabase.com/dashboard' },
              { type: 'sentry', url: 'https://laststance.sentry.io/' },
              { type: 'figma', url: 'https://figma.com/file/1' },
              { type: 'my-service', url: 'https://my.example.com/' },
            ],
          }),
        ],
        {
          address: '/cockpit?repo=laststance/gitbox',
          customLinkTypes: [{ value: 'my-service', label: 'My Service' }],
        },
      )

      // Assert
      expect(servicesOf('Deployment')).toHaveTextContent(
        'Vercel · gitbox.vercel.app',
      )
      expect(servicesOf('Database')).toHaveTextContent('Supabase')
      expect(servicesOf('Monitoring')).toHaveTextContent('Sentry')
      expect(servicesOf('Design')).toHaveTextContent('Figma')
      expect(
        within(servicesOf('Product')).getByRole('button', {
          name: 'Add link for Product',
        }),
      ).toBeVisible()
      expect(
        within(servicesOf('Other')).getByRole('link', {
          name: 'My Service · my.example.com',
        }),
      ).toHaveAttribute('href', 'https://my.example.com/')
      expect(within(details()).getByText('Ask about the license')).toBeVisible()
    })

    test('a repository that was renamed is found by the name its card has', () => {
      // Act
      renderCockpit(
        [
          buildOnBoard({
            id: 1,
            name: 'gitbox',
            cards: [buildCard('the-old-name')],
          }),
        ],
        { address: '/cockpit?repo=laststance/the-old-name' },
      )

      // Assert
      expect(details()).toBeVisible()
    })

    test('a repository on no board gets a message that leads to Repository Inbox', () => {
      // Act
      renderCockpit([buildOnBoard({ id: 1, name: 'gitbox' })], {
        address: '/cockpit?repo=laststance/nsx',
      })

      // Assert
      expect(screen.getByText(/laststance\/nsx is on no board/)).toBeVisible()
      expect(
        screen.getByRole('link', { name: 'Open it in Repository Inbox' }),
      ).toHaveAttribute('href', '/inbox?repo=laststance%2Fnsx')
      expect(cardNames()).toEqual(['laststance/gitbox'])
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // Value: protects=no link leads to a page the user has turned off, and the message is still there; fails_when=the message forgets to ask; why_new=Repository Inbox can be turned off; seam=the provider is given by hand; no_claim=none beyond protects
    test('that message leads to no Repository Inbox that is turned off', () => {
      // Act
      renderCockpit([buildOnBoard({ id: 1, name: 'gitbox' })], {
        address: '/cockpit?repo=laststance/nsx',
        offPageIds: ['inbox'],
      })

      // Assert
      expect(screen.getByText(/laststance\/nsx is on no board/)).toBeVisible()
      expect(
        screen.queryByRole('link', { name: 'Open it in Repository Inbox' }),
      ).not.toBeInTheDocument()
    })

    test('a repository GitHub does not return gets a message that leads to its card', () => {
      // Act
      renderCockpit([], {
        address: '/cockpit?repo=laststance/deleted',
        cardsWithoutRepository: [buildCard('deleted')],
      })

      // Assert
      expect(
        screen.getByText(/GitHub does not return laststance\/deleted/),
      ).toBeVisible()
    })
  })

  describe('a note that is edited here', () => {
    const gitbox = buildOnBoard({
      id: 1,
      name: 'gitbox',
      stage: 'Active',
      note: 'Ask about the license',
    })

    test('is shown with its links and their number before the server has answered', async () => {
      // Arrange
      const answer =
        Promise.withResolvers<Awaited<ReturnType<typeof upsertProjectInfo>>>()
      vi.mocked(upsertProjectInfo).mockReturnValue(answer.promise)
      typed.links = [{ type: 'vercel', url: 'https://gitbox.vercel.app' }]
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })

      // Act
      await openNoteWith(
        user,
        within(details()).getByRole('button', { name: 'Edit Note & Links' }),
      )
      await user.click(screen.getByRole('button', { name: 'Save Note' }))

      // Assert
      expect(within(details()).getByText('Renew the domain')).toBeVisible()
      expect(servicesOf('Deployment')).toHaveTextContent('Vercel')
      expect(
        screen.getByRole('button', {
          name: 'Note & links (1) of laststance/gitbox',
          hidden: true,
        }),
      ).toBeInTheDocument()
      await act(async () => answer.resolve(storedAs(typed.text, typed.links)))
      expect(within(details()).getByText('Renew the domain')).toBeVisible()
    })

    test('is the old one again when the server refuses it', async () => {
      // Arrange
      vi.mocked(upsertProjectInfo).mockResolvedValue({
        success: false,
        error: 'Failed to save project information',
      })
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })

      // Act
      await openNoteWith(
        user,
        within(details()).getByRole('button', { name: 'Edit Note & Links' }),
      )
      await user.click(screen.getByRole('button', { name: 'Save Note' }))

      // Assert
      expect(
        await within(details()).findByText('Ask about the license'),
      ).toBeVisible()
      expect(
        within(details()).queryByText('Renew the domain'),
      ).not.toBeInTheDocument()
      // The dialog keeps the draft for this alone
      expect(typed.outcome).toBe('refused')
    })

    test('shows the line an agent added meanwhile, as the server stored it', async () => {
      // Arrange
      vi.mocked(upsertProjectInfo).mockResolvedValue({
        success: true,
        data: {
          outcome: 'stored',
          note: 'Renew the domain\nv1 is live.',
          links: [{ type: 'vercel', url: 'https://gitbox.vercel.app' }],
          savedAt: LOADED_AT + 1,
        },
      })
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })

      // Act
      await openNoteWith(
        user,
        within(details()).getByRole('button', { name: 'Edit Note & Links' }),
      )
      await user.click(screen.getByRole('button', { name: 'Save Note' }))

      // Assert
      expect(await within(details()).findByText(/v1 is live\./)).toBeVisible()
      expect(servicesOf('Deployment')).toHaveTextContent('Vercel')
    })

    test('is the one the dialog has read, also when the dialog is closed without Save', async () => {
      // Arrange: written elsewhere after the page was loaded
      vi.mocked(getProjectInfo).mockResolvedValue({
        success: true,
        data: {
          note: 'Written in another tab',
          links: [{ type: 'vercel', url: 'https://gitbox.vercel.app' }],
          updatedAt: new Date(LOADED_AT + 1000).toISOString(),
        },
      })
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })

      // Act
      await openNoteWith(
        user,
        within(details()).getByRole('button', { name: 'Edit Note & Links' }),
      )
      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      // Assert
      expect(
        within(details()).getByText('Written in another tab'),
      ).toBeVisible()
      expect(servicesOf('Deployment')).toHaveTextContent('Vercel')
      expect(upsertProjectInfo).not.toHaveBeenCalled()
    })

    test('is the one that is stored when it was changed elsewhere, until the user has chosen', async () => {
      // Arrange
      vi.mocked(upsertProjectInfo).mockResolvedValue({
        success: true,
        data: {
          outcome: 'changed',
          note: 'Written in another tab',
          links: [],
          savedAt: LOADED_AT + 1,
        },
      })
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })

      // Act
      await openNoteWith(
        user,
        within(details()).getByRole('button', { name: 'Edit Note & Links' }),
      )
      await user.click(screen.getByRole('button', { name: 'Save Note' }))

      // Assert
      expect(
        await within(details()).findByText('Written in another tab'),
      ).toBeVisible()
      expect(
        within(details()).queryByText('Renew the domain'),
      ).not.toBeInTheDocument()
    })

    test('a second edit starts from the note and the time the first one saved', async () => {
      // Arrange
      vi.mocked(getProjectInfo)
        .mockResolvedValueOnce({
          success: true,
          data: {
            note: 'first text',
            links: [],
            updatedAt: '2026-12-27T10:00:00Z',
          },
        })
        .mockResolvedValueOnce({
          success: true,
          data: {
            note: 'second text',
            links: [{ type: 'vercel', url: 'https://gitbox.vercel.app' }],
            updatedAt: '2026-12-27T10:05:00Z',
          },
        })
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })
      const editButton = within(details()).getByRole('button', {
        name: 'Edit Note & Links',
      })

      // Act, Assert
      expect(await openNoteWith(user, editButton)).toHaveTextContent(
        'Opened with first text, 0 links, saved 2026-12-27T10:00:00Z',
      )
      await user.click(screen.getByRole('button', { name: 'Save Note' }))
      typed.text = 'Renew it for two years'
      expect(await openNoteWith(user, editButton)).toHaveTextContent(
        'Opened with second text, 1 links, saved 2026-12-27T10:05:00Z',
      )
      await user.click(screen.getByRole('button', { name: 'Save Note' }))
      expect(
        within(details()).getByText('Renew it for two years'),
      ).toBeVisible()
      expect(upsertProjectInfo).toHaveBeenCalledTimes(2)
    })

    test('the dialog waits for a save that is on its way before it reads the note', async () => {
      // Arrange
      const answer =
        Promise.withResolvers<Awaited<ReturnType<typeof upsertProjectInfo>>>()
      vi.mocked(upsertProjectInfo).mockReturnValueOnce(answer.promise)
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })
      const editButton = within(details()).getByRole('button', {
        name: 'Edit Note & Links',
      })
      await openNoteWith(user, editButton)
      await user.click(screen.getByRole('button', { name: 'Save Note' }))

      // Act
      await user.click(editButton)

      // Assert
      expect(getProjectInfo).toHaveBeenCalledTimes(1)
      await act(async () => answer.resolve(storedAs(typed.text, typed.links)))
      expect(getProjectInfo).toHaveBeenCalledTimes(2)
    })

    test('a save without an answer does not hold up the note of another repository', async () => {
      // Arrange
      const answer = holdNextSave()
      const { user } = renderCockpit([
        gitbox,
        buildOnBoard({ id: 2, name: 'nsx', stage: 'Active' }),
      ])
      await openNoteWith(
        user,
        screen.getByRole('button', { name: 'Add deploy of laststance/gitbox' }),
      )
      await user.click(screen.getByRole('button', { name: 'Save Note' }))

      // Act
      await user.click(
        screen.getByRole('button', { name: 'Add deploy of laststance/nsx' }),
      )

      // Assert
      expect(
        await screen.findByRole('dialog', {
          name: 'Project Note of laststance/nsx',
        }),
      ).toBeVisible()
      await answer()
    })

    test('of two notes asked for in a row only the second one opens, also when it waits for its save', async () => {
      // Arrange: a save of gitbox is on its way, and the note of nsx is read
      const answerSave = holdNextSave()
      const { user } = renderCockpit([
        gitbox,
        buildOnBoard({ id: 2, name: 'nsx', stage: 'Active' }),
      ])
      const openGitbox = screen.getByRole('button', {
        name: 'Add deploy of laststance/gitbox',
      })
      await openNoteWith(user, openGitbox)
      await user.click(screen.getByRole('button', { name: 'Save Note' }))
      const nsx =
        Promise.withResolvers<Awaited<ReturnType<typeof getProjectInfo>>>()
      vi.mocked(getProjectInfo).mockReturnValueOnce(nsx.promise)
      await user.click(
        screen.getByRole('button', { name: 'Add deploy of laststance/nsx' }),
      )
      await waitFor(() => expect(getProjectInfo).toHaveBeenCalledTimes(2))

      // Act
      await user.click(openGitbox)
      await act(async () =>
        nsx.resolve({ success: true, data: { note: 'of nsx', links: [] } }),
      )

      // Assert
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await answerSave()
      expect(
        await screen.findByRole('dialog', {
          name: 'Project Note of laststance/gitbox',
        }),
      ).toHaveTextContent('Opened with nothing')
    })

    test('a note that is still being read stays shut when the details are closed meanwhile', async () => {
      // Arrange
      const answer =
        Promise.withResolvers<Awaited<ReturnType<typeof getProjectInfo>>>()
      vi.mocked(getProjectInfo).mockReturnValueOnce(answer.promise)
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })
      await user.click(
        within(details()).getByRole('button', { name: 'Edit Note & Links' }),
      )
      await waitFor(() => expect(getProjectInfo).toHaveBeenCalled())

      // Act
      await user.keyboard('{Escape}')
      await act(async () => answer.resolve({ success: true, data: null }))

      // Assert
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    test('the focus goes back to the control that opened the dialog', async () => {
      // Arrange
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })
      const addLink = within(servicesOf('Database')).getByRole('button')

      // Act
      await openNoteWith(user, addLink)
      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      // Assert
      await waitFor(() => expect(addLink).toHaveFocus())
      expect(details()).toBeVisible()
    })

    test('the focus goes to Edit Note & Links when the added link took the place of the button', async () => {
      // Arrange
      typed.links = [{ type: 'neon', url: 'https://neon.tech' }]
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })

      // Act
      await openNoteWith(
        user,
        within(servicesOf('Database')).getByRole('button'),
      )
      await user.click(screen.getByRole('button', { name: 'Save Note' }))

      // Assert
      expect(servicesOf('Database')).toHaveTextContent('Neon · neon.tech')
      await waitFor(() =>
        expect(
          within(details()).getByRole('button', { name: 'Edit Note & Links' }),
        ).toHaveFocus(),
      )
    })

    test('the focus goes to Note & links when a deployment was added from the card', async () => {
      // Arrange
      typed.links = [{ type: 'vercel', url: 'https://gitbox.vercel.app' }]
      const { user } = renderCockpit([gitbox])

      // Act
      await openNoteWith(
        user,
        screen.getByRole('button', { name: 'Add deploy of laststance/gitbox' }),
      )
      await user.click(screen.getByRole('button', { name: 'Save Note' }))

      // Assert
      expect(
        screen.getByRole('link', { name: 'Deploy of laststance/gitbox' }),
      ).toHaveAttribute('href', 'https://gitbox.vercel.app/')
      await waitFor(() =>
        expect(
          screen.getByRole('button', {
            name: 'Note & links (1) of laststance/gitbox',
          }),
        ).toHaveFocus(),
      )
    })

    test('a link type made in the dialog gets its label', async () => {
      // Arrange
      typed.links = [{ type: 'status-page', url: 'https://status.example.com' }]
      vi.mocked(getUserPresets).mockResolvedValue({
        success: true,
        data: [
          {
            id: toUserLinkPresetId('preset-1'),
            value: 'status-page',
            label: 'Status Page',
            icon: 'Link',
          },
        ],
      })
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })

      // Act
      await openNoteWith(
        user,
        within(details()).getByRole('button', { name: 'Edit Note & Links' }),
      )
      await user.click(screen.getByRole('button', { name: 'Save Note' }))

      // Assert
      await waitFor(() =>
        expect(servicesOf('Other')).toHaveTextContent('Status Page'),
      )
    })

    test.each([
      { which: 'the note', isReadFirst: true },
      { which: 'the save', isReadFirst: false },
    ])(
      'a note asked for before a slow save was answered does not hide what that save stored, when $which is answered first',
      async ({ isReadFirst }) => {
        // Arrange: Save has no answer after 15 seconds, and the note is read again
        vi.useFakeTimers({ shouldAdvanceTime: true })
        const answer = holdNextSave()
        const { user } = renderCockpit([gitbox], {
          address: '/cockpit?repo=laststance/gitbox',
        })
        const edit = within(details()).getByRole('button', {
          name: 'Edit Note & Links',
        })
        await openNoteWith(user, edit)
        await user.click(screen.getByRole('button', { name: 'Save Note' }))
        await act(async () => vi.advanceTimersByTimeAsync(15_000))
        vi.useRealTimers()
        const read =
          Promise.withResolvers<Awaited<ReturnType<typeof getProjectInfo>>>()
        vi.mocked(getProjectInfo).mockReturnValueOnce(read.promise)
        await user.click(edit)
        await waitFor(() => expect(getProjectInfo).toHaveBeenCalledTimes(2))
        const answerRead = async (): Promise<void> =>
          act(async () =>
            read.resolve({
              success: true,
              data: {
                note: 'Stored before the slow save',
                links: [],
                updatedAt: new Date(LOADED_AT + 1000).toISOString(),
              },
            }),
          )

        // Act
        if (isReadFirst) {
          await answerRead()
          await answer()
        } else {
          await answer()
          await answerRead()
        }
        await user.click(await screen.findByRole('button', { name: 'Cancel' }))

        // Assert
        expect(within(details()).getByText('Renew the domain')).toBeVisible()
        expect(
          within(details()).queryByText('Stored before the slow save'),
        ).not.toBeInTheDocument()
      },
    )

    test('a save without an answer in 15 seconds is reported, and the text stays', async () => {
      // Arrange
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const answer = holdNextSave()
      const { user } = renderCockpit([gitbox], {
        address: '/cockpit?repo=laststance/gitbox',
      })
      await openNoteWith(
        user,
        within(details()).getByRole('button', { name: 'Edit Note & Links' }),
      )
      await user.click(screen.getByRole('button', { name: 'Save Note' }))

      // Act
      await act(async () => vi.advanceTimersByTimeAsync(15_000))
      vi.useRealTimers()

      // Assert
      expect(toast.warning).toHaveBeenCalledExactlyOnceWith(
        'Could not confirm that the change was saved',
        expect.objectContaining({
          action: expect.objectContaining({ label: 'Reload page' }),
        }),
      )
      expect(within(details()).getByText('Renew the domain')).toBeVisible()
      await answer()
    })
  })
})
