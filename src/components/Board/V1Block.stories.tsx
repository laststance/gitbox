/**
 * V1Block Component Stories
 *
 * What is left until a repository is v1, on its card. The first stories show
 * the block in each of its states. The stories under "on a board" run it on a
 * real board of one card, whose Server Actions answer when the story says so:
 * only a browser takes the keyboard focus away from a control that is
 * disabled while it waits. The last of them save the v1 plan dialog, which the
 * card opens.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import {
  expect,
  fn,
  mocked,
  screen,
  userEvent,
  waitFor,
  within,
} from 'storybook/test'

import { withAuthResultRateLimit } from '@/lib/actions/auth-guard'
import type { ActionResult } from '@/lib/actions/types'
import type { V1Plan } from '@/lib/models/domain'
import { toBoardId, toRepoCardId, toStatusListId } from '@/lib/types/brands'

import { KanbanBoard } from './KanbanBoard'
import { V1Block } from './V1Block'

const DRAFT: V1Plan = {
  definition: 'Turns one .md file into a PDF with one command.',
  steps: [
    { text: 'README.md has install and usage sections', done: false },
    { text: 'pnpm test passes in CI', done: false },
    { text: 'npm view md2pdf-cli version prints 1.0.0', done: false },
  ],
  proofUrl: null,
  releaseUrl: null,
  approvedAt: null,
  doneAt: null,
}

const APPROVED: V1Plan = {
  ...DRAFT,
  steps: [
    { text: 'README.md has install and usage sections', done: true },
    { text: 'pnpm test passes in CI', done: false },
    { text: 'npm view md2pdf-cli version prints 1.0.0', done: false },
  ],
  approvedAt: '2026-12-26T09:00:00+00:00',
}

const READY: V1Plan = {
  ...APPROVED,
  steps: DRAFT.steps.map((step) => ({ ...step, done: true })),
}

const DONE: V1Plan = { ...READY, doneAt: '2026-12-28T09:00:00+00:00' }

/** The title as text. The button of Compact Mode has the same words. */
const TITLE = { selector: 'p' }

const meta = {
  title: 'Board/V1Block',
  component: V1Block,
  args: {
    repository: 'laststance/md2pdf-cli',
    plan: DRAFT,
    onAction: fn(),
    onEdit: fn(),
  },
  decorators: [
    (Story) => (
      <div className="bg-card w-[248px]">
        <Story />
      </div>
    ),
  ],
  tags: ['autodocs'],
} satisfies Meta<typeof V1Block>

export default meta
type Story = StoryObj<typeof meta>

/** An agent wrote the plan. There is nothing to tick before the approval. */
export const Draft: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Draft')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Approve' })).toBeVisible()
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3)
    await expect(canvas.queryByRole('checkbox')).not.toBeInTheDocument()
  },
}

/** Nothing is left: the CI run is there to look at before approving. */
export const DraftWithoutSteps: Story = {
  args: {
    plan: {
      ...DRAFT,
      steps: [],
      proofUrl: 'https://github.com/laststance/md2pdf-cli/actions/runs/1',
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No steps left')).toBeVisible()
    const proof = canvas.getByRole('link', { name: 'Proof' })
    await expect(proof).toHaveAttribute(
      'href',
      'https://github.com/laststance/md2pdf-cli/actions/runs/1',
    )
    await expect(proof).toHaveAttribute('target', '_blank')
  },
}

/**
 * An approved plan that was edited is a draft again. A step that was done and
 * kept its text is struck through.
 */
export const DraftWithADoneStep: Story = {
  args: { plan: { ...APPROVED, approvedAt: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Draft')).toBeVisible()
    await expect(
      canvas.getByText('README.md has install and usage sections'),
    ).toHaveStyle({ textDecorationLine: 'line-through' })
    await expect(canvas.getByText('pnpm test passes in CI')).toHaveStyle({
      textDecorationLine: 'none',
    })
  },
}

/**
 * The pencil opens the dialog. A finger gets 44px around its 36px, which
 * reaches 4px to each side: Proof and Approve stand further off.
 */
export const EditButtonStandsClearOfProofAndApprove: Story = {
  args: {
    plan: {
      ...DRAFT,
      proofUrl: 'https://github.com/laststance/md2pdf-cli/actions/runs/1',
    },
  },
  play: async ({ canvas, args }) => {
    const proof = canvas
      .getByRole('link', { name: 'Proof' })
      .getBoundingClientRect()
    const editButton = canvas.getByRole('button', { name: 'Edit v1 Plan' })
    const edit = editButton.getBoundingClientRect()
    const approve = canvas
      .getByRole('button', { name: 'Approve' })
      .getBoundingClientRect()

    await expect(edit.width).toBe(36)
    await expect(edit.left - proof.right).toBeGreaterThanOrEqual(4)
    await expect(approve.left - edit.right).toBeGreaterThanOrEqual(4)

    await userEvent.click(editButton)
    await expect(args.onEdit).toHaveBeenCalledTimes(1)
  },
}

/** Approved: the header counts what is left, and a done step stays. */
export const Approved: Story = {
  args: { plan: APPROVED },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('v1 · 2 left', TITLE)).toBeVisible()
    await expect(
      canvas.queryByRole('button', { name: 'Approve' }),
    ).not.toBeInTheDocument()
    await expect(
      canvas.getByRole('checkbox', {
        name: 'README.md has install and usage sections',
      }),
    ).toBeChecked()

    // The text of a step is part of its tick box
    await userEvent.click(canvas.getByText('pnpm test passes in CI'))
    await expect(args.onAction).toHaveBeenCalledWith({
      type: 'checkStep',
      step: 'pnpm test passes in CI',
      done: true,
    })
  },
}

/** Every step is done. Unticking one brings the plan back to approved. */
export const ReadyToRelease: Story = {
  args: { plan: READY },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('v1 · Ready to release', TITLE)).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Mark v1 Done' }))
    await expect(args.onAction).toHaveBeenCalledWith({ type: 'markDone' })

    await userEvent.click(
      canvas.getByRole('checkbox', { name: 'pnpm test passes in CI' }),
    )
    await expect(args.onAction).toHaveBeenLastCalledWith({
      type: 'checkStep',
      step: 'pnpm test passes in CI',
      done: false,
    })
  },
}

/** The work ended: one line. The owner's own word needs no release. */
export const Done: Story = {
  args: { plan: DONE },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('v1-block')).toHaveTextContent(
      /^v1 done · Dec 28, 2026$/,
    )
    await expect(canvas.queryByRole('link')).not.toBeInTheDocument()
  },
}

/** An agent marked it done, with the release that closed the repository. */
export const DoneWithRelease: Story = {
  args: {
    plan: {
      ...DONE,
      releaseUrl:
        'https://github.com/laststance/md2pdf-cli/releases/tag/v1.0.0',
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Release' })).toHaveAttribute(
      'href',
      'https://github.com/laststance/md2pdf-cli/releases/tag/v1.0.0',
    )
  },
}

/** Compact Mode is an attribute of the page; the block reads it in its CSS. */
const useCompactMode = (): (() => void) => {
  document.documentElement.dataset.density = 'compact'
  return () => delete document.documentElement.dataset.density
}

/**
 * In Compact Mode an approved plan is its title. A press opens the rest, a
 * change inside leaves it open, and a second press closes it.
 */
export const CompactApproved: Story = {
  args: { plan: APPROVED },
  beforeEach: useCompactMode,
  play: async ({ canvas, args }) => {
    // Arrange
    const title = canvas.getByRole('button', { name: 'v1 · 2 left' })
    await expect(title).toHaveAttribute('aria-expanded', 'false')
    await expect(canvas.queryByRole('checkbox')).not.toBeInTheDocument()
    await expect(
      canvas.getByText('Turns one .md file into a PDF with one command.'),
    ).not.toBeVisible()
    // One line, and as narrow as its text
    const block = canvas.getByRole('group')
    await expect(block.offsetHeight).toBeLessThanOrEqual(34)
    await expect(block.offsetWidth).toBeLessThan(160)

    // Act: with the keyboard
    title.focus()
    await userEvent.keyboard('{Enter}')

    // Assert: the focus stays on the title
    await expect(title).toHaveFocus()
    await expect(title).toHaveAttribute('aria-expanded', 'true')
    await expect(canvas.getAllByRole('checkbox')).toHaveLength(3)
    await expect(
      canvas.getByRole('button', { name: 'Edit v1 Plan' }),
    ).toBeVisible()

    // Act: a tick inside the open block
    await userEvent.click(
      canvas.getByRole('checkbox', { name: 'pnpm test passes in CI' }),
    )

    // Assert
    await expect(args.onAction).toHaveBeenCalledWith({
      type: 'checkStep',
      step: 'pnpm test passes in CI',
      done: true,
    })
    await expect(title).toHaveAttribute('aria-expanded', 'true')

    // Act + Assert
    await userEvent.click(title)
    await expect(title).toHaveAttribute('aria-expanded', 'false')
    await expect(canvas.queryByRole('checkbox')).not.toBeInTheDocument()
  },
}

/** Nothing is left to tick: the short form says what comes next. */
export const CompactReadyToRelease: Story = {
  args: { plan: READY },
  beforeEach: useCompactMode,
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole('button', { name: 'Mark v1 Done' }),
    ).not.toBeInTheDocument()

    await userEvent.click(
      canvas.getByRole('button', { name: 'v1 · Ready to release' }),
    )

    await expect(
      canvas.getByRole('button', { name: 'Mark v1 Done' }),
    ).toBeVisible()
  },
}

/** A draft waits for Approve, so it is whole in Compact Mode too. */
export const CompactDraft: Story = {
  beforeEach: useCompactMode,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Approve' })).toBeVisible()
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3)
    await expect(
      canvas.queryByRole('button', { name: /^v1/ }),
    ).not.toBeInTheDocument()
  },
}

/**
 * The tick boxes stand close together. A press in the middle of one never
 * reaches the box above or below it.
 */
export const EachTickBoxAnswersForItself: Story = {
  args: { plan: APPROVED },
  play: async ({ canvas }) => {
    for (const checkbox of canvas.getAllByRole('checkbox')) {
      const { left, top, width, height } = checkbox.getBoundingClientRect()
      for (const part of [0.1, 0.5, 0.9]) {
        const pressed = document.elementFromPoint(
          left + width / 2,
          top + height * part,
        )
        await expect(checkbox.contains(pressed)).toBe(true)
      }
    }
  },
}

const COLUMN_ID = toStatusListId('column-1')

/** A board with the one card of laststance/md2pdf-cli, in the given state. */
function onABoard(plan: V1Plan | null): Pick<Story, 'render'> {
  return {
    render: () => (
      <KanbanBoard
        boardId="board-v1-block"
        initialStatusLists={[
          {
            id: COLUMN_ID,
            title: 'v1 作業中',
            color: '#6B7280',
            gridRow: 0,
            gridCol: 0,
            boardId: toBoardId('board-v1-block'),
            createdAt: '2026-12-22T00:00:00Z',
            updatedAt: '2026-12-22T00:00:00Z',
          },
        ]}
        initialRepoCards={[
          {
            id: toRepoCardId('card-1'),
            title: 'laststance/md2pdf-cli',
            statusId: COLUMN_ID,
            boardId: toBoardId('board-v1-block'),
            repoOwner: 'laststance',
            repoName: 'md2pdf-cli',
            order: 0,
            meta: {},
            createdAt: '2026-12-22T00:00:00Z',
            updatedAt: '2026-12-22T00:00:00Z',
          },
        ]}
        initialV1Plans={{ 'card-1': plan }}
      />
    ),
  }
}

/** Lets the browser draw twice: then a disabled control has lost the focus. */
async function letTheBrowserDraw(): Promise<void> {
  for (let frame = 0; frame < 2; frame++) {
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
}

/** Holds the next change of a plan until the story answers it. */
function holdAnswer(): (answer: ActionResult<V1Plan | null>) => void {
  const { promise, resolve } =
    Promise.withResolvers<ActionResult<V1Plan | null>>()
  mocked(withAuthResultRateLimit).mockReturnValue(promise)
  return resolve
}

/** Approve is gone once the plan is approved, so the card takes the focus. */
export const ApproveHandsTheFocusToTheCard: Story = {
  ...onABoard(DRAFT),
  play: async ({ canvas }) => {
    const answer = holdAnswer()
    const approve = await canvas.findByRole('button', { name: 'Approve' })

    // Act: Enter approves, and the browser takes the focus away
    approve.focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(async () => expect(approve).toBeDisabled())
    await letTheBrowserDraw()
    await expect(document.activeElement).toBe(document.body)
    answer({
      success: true,
      data: { ...DRAFT, approvedAt: '2026-12-26T09:00:00+00:00' },
    })

    // Assert
    await expect(await canvas.findByText('v1 · 3 left', TITLE)).toBeVisible()
    await expect(
      document.activeElement?.getAttribute('data-repo-card-id'),
    ).toBe('card-1')
  },
}

/** The answer a card gets when the plan changed elsewhere. */
const PLAN_CHANGED: ActionResult<V1Plan | null> = {
  success: false,
  error: 'The v1 plan has changed',
  errorCode: 'V1_PLAN_CHANGED',
}

/**
 * The plan changed elsewhere. The fetch that follows draws the block anew and
 * can take Approve away (the plan was approved or cleared there), so the card
 * takes the focus.
 */
export const ChangedPlanHandsTheFocusToTheCard: Story = {
  ...onABoard(DRAFT),
  play: async ({ canvas }) => {
    const answer = holdAnswer()
    const approve = await canvas.findByRole('button', { name: 'Approve' })

    // Act: Enter approves, and the browser takes the focus away
    approve.focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(async () => expect(approve).toBeDisabled())
    await letTheBrowserDraw()
    await expect(document.activeElement).toBe(document.body)
    answer(PLAN_CHANGED)

    // Assert
    await waitFor(async () => expect(approve).toBeEnabled())
    await expect(
      document.activeElement?.getAttribute('data-repo-card-id'),
    ).toBe('card-1')
  },
}

/** The same, for an answer that comes while Approve still has the focus. */
export const QuickChangedPlanAnswerHandsTheFocusToTheCard: Story = {
  ...onABoard(DRAFT),
  play: async ({ canvas }) => {
    const answer = holdAnswer()
    const approve = await canvas.findByRole('button', { name: 'Approve' })

    // Act
    approve.focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(async () => expect(approve).toBeDisabled())
    answer(PLAN_CHANGED)

    // Assert
    await waitFor(async () => expect(approve).toBeEnabled())
    await expect(
      document.activeElement?.getAttribute('data-repo-card-id'),
    ).toBe('card-1')
  },
}

/** A press while another one waits is not sent: it would carry the old plan. */
export const OnePressAtATime: Story = {
  ...onABoard(APPROVED),
  play: async ({ canvas }) => {
    const answer = holdAnswer()
    const secondStep = await canvas.findByRole('checkbox', {
      name: 'pnpm test passes in CI',
    })
    const thirdStep = canvas.getByRole('checkbox', {
      name: 'npm view md2pdf-cli version prints 1.0.0',
    })

    // Act
    await userEvent.click(secondStep)
    await waitFor(async () => expect(secondStep).toBeDisabled())
    await userEvent.click(secondStep, { pointerEventsCheck: 0 })
    await userEvent.click(thirdStep, { pointerEventsCheck: 0 })

    // Assert
    await expect(withAuthResultRateLimit).toHaveBeenCalledTimes(1)
    answer({ success: true, data: APPROVED })
    await waitFor(async () => expect(thirdStep).toBeEnabled())
  },
}

/** A tick box is still there after the answer, and has the focus again. */
export const TickBoxKeepsTheFocus: Story = {
  ...onABoard(APPROVED),
  play: async ({ canvas }) => {
    const answer = holdAnswer()
    const tickBox = await canvas.findByRole('checkbox', {
      name: 'pnpm test passes in CI',
    })

    // Act: Space ticks the box, and the browser takes its focus away
    tickBox.focus()
    await userEvent.keyboard(' ')
    await waitFor(async () => expect(tickBox).toBeDisabled())
    await letTheBrowserDraw()
    await expect(document.activeElement).toBe(document.body)
    answer({
      success: true,
      data: {
        ...APPROVED,
        steps: APPROVED.steps.map((step) =>
          step.text === 'pnpm test passes in CI'
            ? { ...step, done: true }
            : step,
        ),
      },
    })

    // Assert
    await expect(await canvas.findByText('v1 · 1 left', TITLE)).toBeVisible()
    await expect(tickBox).toHaveFocus()
    await expect(tickBox).toBeChecked()
  },
}

/** A user who went on while the answer was on its way is not pulled back. */
export const FocusStaysWhereTheUserWent: Story = {
  ...onABoard(APPROVED),
  play: async ({ canvas }) => {
    const answer = holdAnswer()
    const tickBox = await canvas.findByRole('checkbox', {
      name: 'pnpm test passes in CI',
    })
    await userEvent.click(tickBox)
    await waitFor(async () => expect(tickBox).toBeDisabled())
    const openNote = canvas.getByRole('button', { name: 'Open note' })
    openNote.focus()

    // Act
    answer({ success: true, data: READY })

    // Assert
    await expect(
      await canvas.findByText('v1 · Ready to release', TITLE),
    ).toBeVisible()
    await expect(openNote).toHaveFocus()
  },
}

/** What the dialog types in the stories below, and the draft it stores. */
const TYPED_DEFINITION = 'Turns a folder of .md files into one PDF.'
const WRITTEN: V1Plan = {
  definition: TYPED_DEFINITION,
  steps: [{ text: 'docs/folders.md exists', done: false }],
  proofUrl: null,
  releaseUrl: null,
  approvedAt: null,
  doneAt: null,
}

/** Fills the empty v1 plan dialog with {@link WRITTEN}. */
async function typeThePlan(dialog: HTMLElement): Promise<void> {
  const fields = within(dialog)
  await userEvent.type(
    fields.getByRole('textbox', { name: 'v1 definition' }),
    TYPED_DEFINITION,
  )
  await userEvent.type(
    fields.getByRole('textbox', { name: 'Step 1' }),
    'docs/folders.md exists',
  )
}

/**
 * Add v1 Plan, saved from the keyboard. Once it is stored the dialog closes,
 * the card shows the draft and has the focus.
 */
export const SavingANewPlanHandsTheFocusToTheCard: Story = {
  ...onABoard(null),
  play: async ({ canvas }) => {
    const answer = holdAnswer()
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Add v1 Plan' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Add v1 Plan' })
    await typeThePlan(dialog)

    // Act: Enter in a step input sends the form
    await userEvent.keyboard('{Enter}')
    await waitFor(async () =>
      expect(
        within(dialog).getByRole('button', { name: 'Saving…' }),
      ).toBeDisabled(),
    )
    await letTheBrowserDraw()
    await expect(document.activeElement).toBe(document.body)
    answer({ success: true, data: WRITTEN })

    // Assert
    await waitFor(async () =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    await expect(await canvas.findByText('Draft')).toBeVisible()
    await waitFor(async () =>
      expect(document.activeElement?.getAttribute('data-repo-card-id')).toBe(
        'card-1',
      ),
    )
  },
}

/**
 * A save the server refused leaves the dialog open with the text, and the
 * pressed button has the focus again.
 */
export const RefusedSaveKeepsTheTextAndTheFocus: Story = {
  ...onABoard(null),
  play: async ({ canvas }) => {
    const answer = holdAnswer()
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Add v1 Plan' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Add v1 Plan' })
    await typeThePlan(dialog)
    const save = within(dialog).getByRole('button', { name: 'Save' })

    // Act
    save.focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(async () => expect(save).toBeDisabled())
    await letTheBrowserDraw()
    await expect(document.activeElement).toBe(document.body)
    answer({ success: false, error: 'The v1 plan could not be saved.' })

    // Assert
    await waitFor(async () => expect(save).toBeEnabled())
    await expect(save).toHaveFocus()
    await expect(
      within(dialog).getByRole('textbox', { name: 'v1 definition' }),
    ).toHaveValue(TYPED_DEFINITION)
  },
}

/**
 * The plan changed elsewhere while it was edited. The modal dialog is still
 * open, so the focus stays in it: on the pressed button, not on the card.
 */
export const ChangedPlanKeepsTheFocusInTheDialog: Story = {
  ...onABoard(DRAFT),
  play: async ({ canvas }) => {
    const answer = holdAnswer()
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Edit v1 Plan' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Edit v1 Plan' })
    const save = within(dialog).getByRole('button', { name: 'Save' })

    // Act
    save.focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(async () => expect(save).toBeDisabled())
    await letTheBrowserDraw()
    answer(PLAN_CHANGED)

    // Assert
    await waitFor(async () => expect(save).toBeEnabled())
    await expect(save).toHaveFocus()
  },
}

/**
 * A done plan is one line on the card. Its menu opens the plan with its text
 * and the state v1 done, and Cancel hands the focus to the card.
 */
export const EditingADonePlanFromTheMenu: Story = {
  ...onABoard(DONE),
  play: async ({ canvas }) => {
    // Arrange: the card has no pencil
    await canvas.findByTestId('v1-block')
    await expect(
      canvas.queryByRole('button', { name: 'Edit v1 Plan' }),
    ).not.toBeInTheDocument()

    // Act
    await userEvent.click(
      canvas.getByRole('button', {
        name: 'Open menu for laststance/md2pdf-cli',
      }),
    )
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Edit v1 Plan' }),
    )

    // Assert: the plan can be read, and the focus is in the dialog
    const dialog = await screen.findByRole('dialog', { name: 'Edit v1 Plan' })
    await expect(dialog).toHaveAccessibleDescription(
      'The v1 plan of laststance/md2pdf-cli. An agent works on it only while it is approved.',
    )
    const definition = within(dialog).getByRole('textbox', {
      name: 'v1 definition',
    })
    await expect(definition).toHaveValue(
      'Turns one .md file into a PDF with one command.',
    )
    await waitFor(async () => expect(definition).toHaveFocus())
    // The menu hands the focus to its button when its closing animation ends.
    // On a slow machine that came after Cancel
    await waitFor(async () =>
      expect(document.querySelector('[role="menu"]')).not.toBeInTheDocument(),
    )
    await expect(
      within(dialog).getByRole('radio', { name: 'v1 done' }),
    ).toBeChecked()

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    )
    await waitFor(async () =>
      expect(document.activeElement?.getAttribute('data-repo-card-id')).toBe(
        'card-1',
      ),
    )
  },
}

/**
 * Cancel closes the dialog and the card has the focus, also for a mouse:
 * the button that opened the dialog is inside the card.
 */
export const CancelHandsTheFocusToTheCard: Story = {
  ...onABoard(DRAFT),
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Edit v1 Plan' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Edit v1 Plan' })

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    )

    await waitFor(async () =>
      expect(document.activeElement?.getAttribute('data-repo-card-id')).toBe(
        'card-1',
      ),
    )
  },
}
