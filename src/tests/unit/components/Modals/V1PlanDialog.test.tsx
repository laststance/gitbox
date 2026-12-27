/**
 * Unit Tests: the v1 plan dialog
 *
 * The owner writes or edits a plan in it and chooses its state. These tests
 * pin what it sends, what it refuses and where it says so, when it closes and
 * when it keeps the typed text, and what it says when the plan changed while
 * it was open. What only a browser does
 * with a disabled control is in `V1PlanDialog.stories.tsx`.
 *
 * @see src/components/Modals/V1PlanDialog.tsx
 */

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { memo, useState } from 'react'
import { describe, expect, test, vi } from 'vitest'

import { V1PlanDialog } from '@/components/Modals/V1PlanDialog'
import type { V1PlanSaveOutcome } from '@/hooks/board/useV1PlanForm'
import type { V1Draft, V1Plan } from '@/lib/models/domain'
import { toRepoCardId } from '@/lib/types/brands'
import { reloadPage } from '@/lib/utils/reload-page'

// A reload would end the test page; the test checks that it was asked for
vi.mock('@/lib/utils/reload-page', () => ({ reloadPage: vi.fn() }))

const DRAFT: V1Plan = {
  definition: 'A user can sort repositories on a board.',
  steps: [
    { text: 'README.md exists', done: false },
    { text: 'pnpm test passes', done: false },
  ],
  proofUrl: null,
  releaseUrl: null,
  approvedAt: null,
  doneAt: null,
}

const APPROVED: V1Plan = { ...DRAFT, approvedAt: '2026-12-26T09:00:00+00:00' }

/** Approved, with nothing left. */
const READY: V1Plan = {
  ...APPROVED,
  steps: [
    { text: 'README.md exists', done: true },
    { text: 'pnpm test passes', done: true },
  ],
}

const DONE: V1Plan = { ...READY, doneAt: '2026-12-28T09:00:00+00:00' }

interface DialogSettings {
  plan?: V1Plan | null
  isPending?: boolean
  isCardOnBoard?: boolean
  onSave?: (draft: V1Draft) => Promise<V1PlanSaveOutcome>
}

/** The dialog of card 1, with the plan and the save the test gives it. */
function renderDialog({
  plan = null,
  isPending = false,
  isCardOnBoard = true,
  onSave = async () => 'stored',
}: DialogSettings = {}) {
  const save = vi.fn(onSave)
  const onClose = vi.fn()
  const dialog = (currentPlan: V1Plan | null) => (
    <V1PlanDialog
      cardId={toRepoCardId('card-1')}
      repository="laststance/gitbox"
      isCardOnBoard={isCardOnBoard}
      plan={currentPlan}
      isPending={isPending}
      onSave={save}
      onClose={onClose}
    />
  )
  const view = render(dialog(plan))
  return {
    save,
    onClose,
    /** The board has another plan. */
    showPlan: (currentPlan: V1Plan | null): void =>
      view.rerender(dialog(currentPlan)),
  }
}

const definitionInput = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'v1 definition' })
const stepInput = (stepNumber: number): HTMLElement =>
  screen.getByRole('textbox', { name: `Step ${stepNumber}` })
const proofInput = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Proof link' })
const saveButton = (): HTMLElement =>
  screen.getByRole('button', { name: 'Save' })
const stateRadio = (label: 'Draft' | 'Approved' | 'v1 done'): HTMLElement =>
  screen.getByRole('radio', { name: label })

/**
 * The text of the dialog's description. `toHaveAccessibleDescription` puts a
 * space around the repository's `span`, which a browser does not.
 */
function descriptionText(): string {
  const descriptionId = screen
    .getByRole('dialog')
    .getAttribute('aria-describedby')
  return document.getElementById(descriptionId ?? '')?.textContent ?? ''
}

/** A press on the dimmed page around the dialog. */
async function pressOutside(
  user: ReturnType<typeof userEvent.setup>,
): Promise<void> {
  // Radix starts to listen for it in a timeout of its own
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
  const overlay = document.querySelector('.fixed.inset-0')
  if (!overlay) throw new Error('The dialog has no overlay')
  await user.click(overlay)
}

describe('V1PlanDialog', () => {
  test('offers empty inputs for a repository without a plan, and says when an agent works on a plan', () => {
    // Act
    renderDialog()

    // Assert
    expect(screen.getByRole('dialog', { name: 'Add v1 Plan' })).toBeVisible()
    expect(descriptionText()).toBe(
      'The v1 plan of laststance/gitbox. An agent works on it only while it is approved.',
    )
    expect(definitionInput()).toHaveValue('')
    expect(stepInput(1)).toHaveValue('')
    expect(stepInput(2)).toHaveValue('')
    expect(stepInput(3)).toHaveValue('')
    expect(proofInput()).toHaveValue('')
  })

  test('fills the inputs from an approved plan', () => {
    // Act
    renderDialog({ plan: APPROVED })

    // Assert
    expect(screen.getByRole('dialog', { name: 'Edit v1 Plan' })).toBeVisible()
    expect(definitionInput()).toHaveValue(
      'A user can sort repositories on a board.',
    )
    expect(stepInput(1)).toHaveValue('README.md exists')
    expect(stepInput(2)).toHaveValue('pnpm test passes')
    expect(stepInput(3)).toHaveValue('')
  })

  test('offers the states Draft, Approved and v1 done, in this order', () => {
    // Act
    renderDialog()

    // Assert
    const group = screen.getByRole('radiogroup', { name: 'State' })
    expect(
      within(group)
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent),
    ).toEqual(['Draft', 'Approved', 'v1 done'])
  })

  test.each<{ repository: string; plan: V1Plan | null; checked: string }>([
    { repository: 'without a plan', plan: null, checked: 'Draft' },
    { repository: 'with a draft', plan: DRAFT, checked: 'Draft' },
    {
      repository: 'with an approved plan',
      plan: APPROVED,
      checked: 'Approved',
    },
    { repository: 'ready to release', plan: READY, checked: 'Approved' },
    { repository: 'marked v1 done', plan: DONE, checked: 'v1 done' },
  ])('starts at $checked for a repository $repository', ({ plan, checked }) => {
    // Act
    renderDialog({ plan })

    // Assert
    expect(screen.getByRole('radio', { checked: true })).toHaveAccessibleName(
      checked,
    )
  })

  test.each([
    {
      state: 'Draft' as const,
      hint: 'You approve it before an agent works on it. An agent may rewrite it.',
    },
    {
      state: 'Approved' as const,
      hint: 'Save approves the text above. An agent may work on its steps.',
    },
    { state: 'v1 done' as const, hint: 'Every step counts as done.' },
  ])('says what Save does once $state is chosen', async ({ state, hint }) => {
    // Arrange: a plan in another state than the chosen one
    const user = userEvent.setup()
    renderDialog({ plan: state === 'Draft' ? APPROVED : DRAFT })

    // Act
    await user.click(stateRadio(state))

    // Assert
    expect(screen.getByText(hint)).toBeVisible()
    expect(
      screen.getByRole('radiogroup', { name: 'State' }),
    ).toHaveAccessibleDescription(hint)
  })

  test.each([
    {
      from: 'an approved plan',
      plan: APPROVED,
      label: 'Draft' as const,
      state: 'draft',
    },
    {
      from: 'a draft',
      plan: DRAFT,
      label: 'Approved' as const,
      state: 'approved',
    },
    { from: 'a draft', plan: DRAFT, label: 'v1 done' as const, state: 'done' },
    {
      from: 'a done plan',
      plan: DONE,
      label: 'Approved' as const,
      state: 'approved',
    },
  ])(
    'Save of $from with $label chosen sends the state $state and the text',
    async ({ plan, label, state }) => {
      // Arrange
      const user = userEvent.setup()
      const { save } = renderDialog({ plan })

      // Act
      await user.click(stateRadio(label))
      await user.click(saveButton())

      // Assert
      expect(save).toHaveBeenCalledExactlyOnceWith({
        definition: 'A user can sort repositories on a board.',
        steps: ['README.md exists', 'pnpm test passes'],
        proofUrl: null,
        state,
      })
    },
  )

  test('a done plan can be read and saved with a corrected text, still done', async () => {
    // Arrange
    const user = userEvent.setup()
    const { save } = renderDialog({ plan: DONE })
    expect(definitionInput()).toHaveValue(
      'A user can sort repositories on a board.',
    )

    // Act
    await user.type(stepInput(3), 'docs/sorting.md exists')
    await user.click(saveButton())

    // Assert
    expect(save).toHaveBeenCalledExactlyOnceWith({
      definition: 'A user can sort repositories on a board.',
      steps: ['README.md exists', 'pnpm test passes', 'docs/sorting.md exists'],
      proofUrl: null,
      state: 'done',
    })
  })

  test('Escape and a press outside leave a chosen state on screen', async () => {
    // Arrange: nothing is typed
    const user = userEvent.setup()
    const { onClose } = renderDialog({ plan: DRAFT })
    await user.click(stateRadio('Approved'))

    // Act
    await user.keyboard('{Escape}')
    await pressOutside(user)

    // Assert
    expect(onClose).not.toHaveBeenCalled()
    expect(stateRadio('Approved')).toBeChecked()
  })

  test('the arrow keys choose a state', async () => {
    // Arrange: the focus is on the checked radio button
    const user = userEvent.setup()
    renderDialog({ plan: DRAFT })
    act(() => stateRadio('Draft').focus())

    // Act: held while the focus moves, as a finger holds a key
    await user.keyboard('{ArrowDown>}')

    // Assert
    await waitFor(() => expect(stateRadio('Approved')).toBeChecked())
    await user.keyboard('{/ArrowDown}')
  })

  test('Save sends the typed plan without the empty steps and closes once it is stored', async () => {
    // Arrange
    const user = userEvent.setup()
    const { save, onClose } = renderDialog()

    // Act: the second input is left empty
    await user.type(definitionInput(), '  A user can share a board. ')
    await user.type(stepInput(1), 'docs/sharing.md exists')
    await user.type(stepInput(3), 'pnpm test passes')
    await user.click(saveButton())

    // Assert
    expect(save).toHaveBeenCalledExactlyOnceWith({
      definition: 'A user can share a board.',
      steps: ['docs/sharing.md exists', 'pnpm test passes'],
      proofUrl: null,
      state: 'draft',
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  test('Save without any text names each missing thing under its input, focuses the first and sends nothing', async () => {
    // Arrange
    const user = userEvent.setup()
    const { save } = renderDialog()

    // Act
    await user.click(saveButton())

    // Assert
    expect(definitionInput()).toHaveAttribute('aria-invalid', 'true')
    expect(definitionInput()).toHaveAccessibleDescription(
      /The v1 definition is empty/,
    )
    expect(proofInput()).toHaveAttribute('aria-invalid', 'true')
    expect(proofInput()).toHaveAccessibleDescription(
      /Without a step left, add the link to the CI run that shows it works/,
    )
    expect(stepInput(1)).toHaveAttribute('aria-invalid', 'false')
    expect(definitionInput()).toHaveFocus()
    expect(save).not.toHaveBeenCalled()
  })

  test('a message about a long step stands under the input it was typed in', async () => {
    // Arrange: the first input is empty, so this is the first step sent
    const user = userEvent.setup()
    const { save } = renderDialog({ plan: { ...DRAFT, steps: [] } })
    await user.click(stepInput(2))
    await user.paste('a'.repeat(121))

    // Act
    await user.click(saveButton())

    // Assert
    expect(stepInput(2)).toHaveAccessibleDescription(
      /A step must be 120 characters or less/,
    )
    expect(stepInput(2)).toHaveFocus()
    expect(stepInput(1)).toHaveAttribute('aria-invalid', 'false')
    expect(save).not.toHaveBeenCalled()
  })

  test('a step typed twice is named under its second input', async () => {
    // Arrange
    const user = userEvent.setup()
    const { save } = renderDialog({ plan: DRAFT })
    await user.type(stepInput(3), 'README.md exists')

    // Act
    await user.click(saveButton())

    // Assert
    expect(stepInput(3)).toHaveAccessibleDescription(
      /Two steps have the same text/,
    )
    expect(stepInput(3)).toHaveFocus()
    expect(stepInput(1)).toHaveAttribute('aria-invalid', 'false')
    expect(save).not.toHaveBeenCalled()
  })

  test('a proof link that is not https is named under its input', async () => {
    // Arrange
    const user = userEvent.setup()
    const { save } = renderDialog({ plan: DRAFT })
    await user.type(proofInput(), 'http://github.com/laststance/gitbox')

    // Act
    await user.click(saveButton())

    // Assert
    expect(proofInput()).toHaveAccessibleDescription(
      /The link must be an https:\/\/ address/,
    )
    expect(proofInput()).toHaveFocus()
    expect(save).not.toHaveBeenCalled()
  })

  test('a message stays while its own input is wrong, whatever else is edited', async () => {
    // Arrange: the first step is too long and the proof link is no https
    const user = userEvent.setup()
    renderDialog({ plan: { ...DRAFT, steps: [] } })
    await user.click(stepInput(1))
    await user.paste('a'.repeat(121))
    await user.type(proofInput(), 'http://github.com/laststance/gitbox')
    await user.click(saveButton())

    // Act
    await user.type(stepInput(2), 'pnpm test passes')

    // Assert
    expect(stepInput(1)).toHaveAccessibleDescription(
      /A step must be 120 characters or less/,
    )
    expect(proofInput()).toHaveAccessibleDescription(
      /The link must be an https:\/\/ address/,
    )

    // One character less is short enough
    await user.type(stepInput(1), '{Backspace}')
    expect(stepInput(1)).toHaveAttribute('aria-invalid', 'false')
    expect(proofInput()).toHaveAttribute('aria-invalid', 'true')
  })

  test('an input stays marked while it is wrong for another reason', async () => {
    // Arrange: without a step, a link that is not https
    const user = userEvent.setup()
    renderDialog({ plan: { ...DRAFT, steps: [] } })
    await user.type(proofInput(), 'http://github.com/laststance/gitbox')
    await user.click(saveButton())

    // Act: now there is no link at all
    await user.clear(proofInput())

    // Assert
    expect(proofInput()).toHaveAttribute('aria-invalid', 'true')
    expect(proofInput()).toHaveAccessibleDescription(
      /Without a step left, add the link to the CI run that shows it works/,
    )
  })

  test('typing a step takes the message about the missing proof link away', async () => {
    // Arrange
    const user = userEvent.setup()
    renderDialog()
    await user.click(saveButton())
    expect(proofInput()).toHaveAttribute('aria-invalid', 'true')

    // Act
    await user.type(stepInput(1), 'README.md exists')

    // Assert: the definition is still empty
    expect(proofInput()).toHaveAttribute('aria-invalid', 'false')
    expect(definitionInput()).toHaveAttribute('aria-invalid', 'true')
  })

  test('changing the first of two equal steps takes the message off the second', async () => {
    // Arrange
    const user = userEvent.setup()
    renderDialog({ plan: DRAFT })
    await user.type(stepInput(3), 'README.md exists')
    await user.click(saveButton())
    expect(stepInput(3)).toHaveAttribute('aria-invalid', 'true')

    // Act
    await user.type(stepInput(1), ' in English')

    // Assert
    expect(stepInput(3)).toHaveAttribute('aria-invalid', 'false')
  })

  test('typing names nothing wrong before Save was pressed', async () => {
    // Arrange
    const user = userEvent.setup()
    renderDialog()

    // Act
    await user.type(proofInput(), 'http')

    // Assert
    expect(proofInput()).toHaveAttribute('aria-invalid', 'false')
    expect(definitionInput()).toHaveAttribute('aria-invalid', 'false')
  })

  test('counts the characters of the v1 definition and cuts nothing off', async () => {
    // Arrange
    const user = userEvent.setup()
    renderDialog()

    // Act
    await user.click(definitionInput())
    await user.paste('a'.repeat(281))

    // Assert
    expect(definitionInput()).toHaveValue('a'.repeat(281))
    expect(screen.getByText('281/280')).toBeVisible()
  })

  test('stays open with the typed text when the plan was not stored', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onClose } = renderDialog({
      plan: DRAFT,
      onSave: async () => 'not stored',
    })
    await user.type(stepInput(3), 'docs/sharing.md exists')

    // Act
    await user.click(saveButton())

    // Assert
    expect(onClose).not.toHaveBeenCalled()
    expect(stepInput(3)).toHaveValue('docs/sharing.md exists')
  })

  // Value: protects=after a save without an answer the way to the truth is under the owner's fingers, in the dialog; fails_when=the message stays a toast behind the modal dialog, or the focus stays on Save, which would wait behind the silent request (#356); why_new=the dialog said nothing; seam=the save is a stand-in; no_claim=the 15 seconds, which useV1PlanState.test.tsx counts
  test('a save without an answer is told in the dialog, and "Reload page" has the focus', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onClose } = renderDialog({
      plan: DRAFT,
      onSave: async () => 'unconfirmed',
    })
    await user.type(stepInput(3), 'docs/sharing.md exists')

    // Act
    await user.click(saveButton())

    // Assert: the text is still there, and the message warns of losing it
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not confirm that the v1 plan was saved. Reload the page to see what was saved. Copy your text first: a reload clears it.',
    )
    const reload = screen.getByRole('button', { name: 'Reload page' })
    expect(reload).toHaveFocus()
    expect(reload).toHaveAccessibleDescription(/Could not confirm/)
    expect(stepInput(3)).toHaveValue('docs/sharing.md exists')
    expect(onClose).not.toHaveBeenCalled()

    // Act
    await user.keyboard('{Enter}')

    // Assert
    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  test('the next Save takes the message about the one before away', async () => {
    // Arrange: the second save is refused, which a toast says
    const user = userEvent.setup()
    const { save } = renderDialog({ plan: null })
    save.mockResolvedValueOnce('unconfirmed').mockResolvedValue('not stored')
    await user.type(definitionInput(), 'A user can sign in.')
    await user.type(stepInput(1), 'README.md exists')
    await user.click(saveButton())
    expect(screen.getByRole('alert')).toBeVisible()

    // Act
    await user.click(saveButton())

    // Assert
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Reload page' }),
    ).not.toBeInTheDocument()
  })

  test('Escape closes a dialog nothing was changed in', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onClose } = renderDialog({ plan: DRAFT })

    // Act
    await user.keyboard('{Escape}')

    // Assert
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  test('a press outside closes a dialog nothing was changed in', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onClose } = renderDialog({ plan: DRAFT })

    // Act
    await pressOutside(user)

    // Assert
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  test('Escape and a press outside leave typed text on screen', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onClose } = renderDialog()
    await user.type(definitionInput(), 'A user can')

    // Act
    await user.keyboard('{Escape}')
    await pressOutside(user)

    // Assert
    expect(onClose).not.toHaveBeenCalled()
    expect(definitionInput()).toHaveValue('A user can')
  })

  test.each([{ button: 'Cancel' }, { button: 'Close' }])(
    '$button closes the dialog with typed text',
    async ({ button }) => {
      // Arrange
      const user = userEvent.setup()
      const { onClose, save } = renderDialog()
      await user.type(definitionInput(), 'A user can')

      // Act
      await user.click(screen.getByRole('button', { name: button }))

      // Assert
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(save).not.toHaveBeenCalled()
    },
  )

  test('while a save runs every control waits and nothing closes the dialog', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onClose } = renderDialog({ plan: DRAFT, isPending: true })

    // Act
    await user.keyboard('{Escape}')
    await pressOutside(user)

    // Assert
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    expect(definitionInput()).toBeDisabled()
    expect(stepInput(1)).toBeDisabled()
    expect(stepInput(2)).toBeDisabled()
    expect(stepInput(3)).toBeDisabled()
    expect(proofInput()).toBeDisabled()
    expect(stateRadio('Draft')).toBeDisabled()
    expect(stateRadio('Approved')).toBeDisabled()
    expect(stateRadio('v1 done')).toBeDisabled()
    expect(onClose).not.toHaveBeenCalled()
  })

  test('says that the plan changed while it was open, and what its definition says now', () => {
    // Arrange
    const { showPlan } = renderDialog({ plan: DRAFT })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    // Act
    showPlan({ ...DRAFT, definition: 'A user can sort projects.' })

    // Assert
    expect(screen.getByRole('status')).toHaveTextContent(
      'The v1 plan changed while this dialog was open. Save replaces it.Its v1 definition now says: “A user can sort projects.”',
    )
    // The inputs keep what they had: Save is what replaces the plan
    expect(definitionInput()).toHaveValue(
      'A user can sort repositories on a board.',
    )
  })

  test('says that the plan was cleared while it was open', () => {
    // Arrange
    const { showPlan } = renderDialog({ plan: DRAFT })

    // Act
    showPlan(null)

    // Assert
    expect(screen.getByRole('status')).toHaveTextContent(
      'The v1 plan changed while this dialog was open. Save replaces it.It was cleared.',
    )
  })

  test.each([
    {
      change: 'an agent wrote other steps',
      opened: DRAFT,
      now: {
        ...DRAFT,
        steps: [
          { text: 'README.md exists', done: true },
          { text: 'docs/sorting.md exists', done: false },
        ],
      },
      sentence:
        'Its steps now: “README.md exists” (done), “docs/sorting.md exists”',
    },
    {
      change: 'the steps are gone and a proof link is there',
      opened: DRAFT,
      now: {
        ...DRAFT,
        steps: [],
        proofUrl: 'https://github.com/laststance/gitbox/actions/runs/1',
      },
      sentence: 'It has no steps now.Its proof link is another one now.',
    },
    {
      change: 'the draft was approved in another tab',
      opened: DRAFT,
      now: APPROVED,
      sentence: 'It is approved now. Save sets the state chosen below.',
    },
    {
      change: 'the approval was taken back in another tab',
      opened: APPROVED,
      now: DRAFT,
      sentence: 'It is a draft now. Save sets the state chosen below.',
    },
    {
      change: 'the repository was marked v1 done',
      opened: READY,
      now: DONE,
      sentence: 'It is marked v1 done now. Save sets the state chosen below.',
    },
  ])('says what Save would replace: $change', ({ opened, now, sentence }) => {
    // Arrange
    const { showPlan } = renderDialog({ plan: opened })

    // Act
    showPlan(now)

    // Assert: the definition is the same, so it is not repeated as news
    expect(screen.getByRole('status').textContent).toBe(
      `The v1 plan changed while this dialog was open. Save replaces it.${sentence}`,
    )
  })

  test('keeps the state it opened with when the draft is approved while it is open', () => {
    // Arrange
    const { showPlan } = renderDialog({ plan: DRAFT })

    // Act
    showPlan(APPROVED)

    // Assert: Save is what would set the plan back to a draft, as the news says
    expect(stateRadio('Draft')).toBeChecked()
  })

  test('says nothing about the state when the last step was ticked while it was open', () => {
    // Arrange
    const { showPlan } = renderDialog({ plan: APPROVED })

    // Act
    showPlan(READY)

    // Assert
    expect(screen.getByRole('status')).not.toHaveTextContent('Save sets')
    expect(screen.getByRole('status')).toHaveTextContent(
      'Its steps now: “README.md exists” (done), “pnpm test passes” (done)',
    )
  })

  test('does not call its own late save a change made by someone else', async () => {
    // Arrange: no answer came in time, so the dialog stays open
    const user = userEvent.setup()
    const { showPlan } = renderDialog({
      plan: APPROVED,
      onSave: async () => 'unconfirmed',
    })
    await user.type(stepInput(3), 'docs/sharing.md exists')
    await user.click(saveButton())

    // Act: the save was stored all the same, and a fetch brings it
    const ownSave: V1Plan = {
      ...APPROVED,
      approvedAt: '2026-12-28T12:00:00+00:00',
      steps: [
        { text: 'README.md exists', done: false },
        { text: 'pnpm test passes', done: false },
        { text: 'docs/sharing.md exists', done: false },
      ],
    }
    showPlan(ownSave)

    // Assert
    expect(screen.getByRole('status').textContent).toBe(
      'The v1 plan is saved now. You can close this dialog.',
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    // Another text than the one that was sent is news
    showPlan({ ...ownSave, definition: 'A user can sort projects.' })
    expect(screen.getByRole('status')).toHaveTextContent(
      'The v1 plan changed while this dialog was open.',
    )
  })

  /** A dialog whose save got no answer, and what the board has once it landed. */
  async function renderLateSave(user: ReturnType<typeof userEvent.setup>) {
    const view = renderDialog({
      plan: APPROVED,
      onSave: async () => 'unconfirmed',
    })
    await user.type(stepInput(3), ' docs/sharing.md exists ')
    await user.click(saveButton())
    const showOwnSave = (): void =>
      view.showPlan({
        ...APPROVED,
        approvedAt: '2026-12-28T12:00:00+00:00',
        steps: [
          { text: 'README.md exists', done: false },
          { text: 'pnpm test passes', done: false },
          { text: 'docs/sharing.md exists', done: false },
        ],
      })
    return { ...view, showOwnSave }
  }

  // Value: protects=text typed after a save without an answer is not called saved, and Escape does not throw it away; fails_when=the message looks at the stored plan only; why_new=no test typed after the save; seam=the board is a rerender; no_claim=Cancel, which always closes
  test('does not call saved what was typed after its late save', async () => {
    // Arrange
    const user = userEvent.setup()
    const { showOwnSave, onClose } = await renderLateSave(user)
    await user.type(definitionInput(), ' And share it.')

    // Act
    showOwnSave()
    await user.keyboard('{Escape}')

    // Assert
    expect(screen.getByRole('status').textContent).toBe(
      'The v1 plan is saved as you sent it. What you changed since is not.',
    )
    expect(onClose).not.toHaveBeenCalled()
  })

  // Value: protects=a dialog with nothing left to save closes with Escape; fails_when=it still compares with the plan it opened with; why_new=as above; seam=the board is a rerender; no_claim=none
  test('Escape closes it once its late save is there', async () => {
    // Arrange
    const user = userEvent.setup()
    const { showOwnSave, onClose } = await renderLateSave(user)

    // Act
    showOwnSave()
    await user.keyboard('{Escape}')

    // Assert
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  test('names a step an agent ticked while an unchanged approved plan was saved', async () => {
    // Arrange: the server refuses the save, because the stored plan is newer
    const user = userEvent.setup()
    const { showPlan } = renderDialog({
      plan: APPROVED,
      onSave: async () => 'not stored',
    })
    await user.click(saveButton())

    // Act: the fetch that follows brings the tick
    showPlan({
      ...APPROVED,
      steps: [
        { text: 'README.md exists', done: true },
        { text: 'pnpm test passes', done: false },
      ],
    })

    // Assert
    expect(screen.getByRole('status')).toHaveTextContent(
      'Its steps now: “README.md exists” (done), “pnpm test passes”',
    )
  })

  test('names a plan an agent closed with a release while it was saved as v1 done here', async () => {
    // Arrange: the agent was first, so the server refuses the save
    const user = userEvent.setup()
    const { showPlan } = renderDialog({
      plan: READY,
      onSave: async () => 'not stored',
    })
    await user.click(screen.getByRole('radio', { name: 'v1 done' }))
    await user.click(saveButton())

    // Act
    showPlan({
      ...DONE,
      releaseUrl: 'https://github.com/laststance/gitbox/releases/tag/v1.0.0',
    })

    // Assert
    expect(screen.getByRole('status')).toHaveTextContent(
      'It is marked v1 done now. Save sets the state chosen below.',
    )
  })

  test('names an approval of the text this dialog sent, which is not its own save', async () => {
    // Arrange: a save of the unchanged draft without an answer
    const user = userEvent.setup()
    const { showPlan } = renderDialog({
      plan: DRAFT,
      onSave: async () => 'unconfirmed',
    })
    await user.click(saveButton())

    // Act: approved in another tab
    showPlan(APPROVED)

    // Assert
    expect(screen.getByRole('status')).toHaveTextContent(
      'It is approved now. Save sets the state chosen below.',
    )
  })

  test('says that Save may be refused once the card has left the board', () => {
    // Act: with the card its plan is gone from the board too
    const { showPlan } = renderDialog({ plan: DRAFT, isCardOnBoard: false })
    showPlan(null)

    // Assert
    expect(screen.getByRole('status').textContent).toBe(
      'The card left this board while this dialog was open.Save may be refused. Copy your text before you close the dialog.',
    )
  })

  test('keeps the state of an approved plan once its card has left the board', () => {
    // Act
    const { showPlan } = renderDialog({ plan: APPROVED, isCardOnBoard: false })
    showPlan(null)

    // Assert
    expect(stateRadio('Approved')).toBeChecked()
  })

  test('gives the card it was opened from the focus when it closes', async () => {
    // Arrange: a card on the page, and a board that removes the dialog
    const Board = memo(function Board() {
      const [isOpen, setIsOpen] = useState(true)
      return (
        <>
          <div tabIndex={0} data-repo-card-id="card-1" aria-label="card" />
          {isOpen && (
            <V1PlanDialog
              cardId={toRepoCardId('card-1')}
              repository="laststance/gitbox"
              isCardOnBoard
              plan={null}
              isPending={false}
              onSave={async () => 'stored'}
              onClose={() => setIsOpen(false)}
            />
          )}
        </>
      )
    })
    render(<Board />)

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))

    // Assert
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.activeElement).toBe(
      document.querySelector('[data-repo-card-id="card-1"]'),
    )
  })

  test('gives the next card the focus when a refused save took its card off the board', async () => {
    // Arrange: the save is refused, and the fetch after it brings a board
    // without the card
    const user = userEvent.setup()
    const Board = memo(function Board() {
      const [isOpen, setIsOpen] = useState(true)
      const [isCardOnBoard, setIsCardOnBoard] = useState(true)
      return (
        <div data-status-column-id="column-1">
          {isCardOnBoard && <div tabIndex={0} data-repo-card-id="card-1" />}
          <div tabIndex={0} data-repo-card-id="card-2" />
          {isOpen && (
            <V1PlanDialog
              cardId={toRepoCardId('card-1')}
              repository="laststance/gitbox"
              isCardOnBoard={isCardOnBoard}
              plan={DRAFT}
              isPending={false}
              onSave={async () => {
                setIsCardOnBoard(false)
                return 'not stored'
              }}
              onClose={() => setIsOpen(false)}
            />
          )}
        </div>
      )
    })
    render(<Board />)
    await user.click(saveButton())

    // Act
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))

    // Assert
    expect(document.activeElement).toBe(
      document.querySelector('[data-repo-card-id="card-2"]'),
    )
  })
})
