/**
 * SetWebsiteDialog Component Stories
 *
 * The dialog that sets where the title of a card leads, in each of its states.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test'

import type { WebsiteSaveOutcome } from '@/hooks/board/useWebsiteLinks'
import { toRepoCardId } from '@/lib/types/brands'

import { SetWebsiteDialog } from './SetWebsiteDialog'

/** A server that answers every save the same way. */
const answerWith = (outcome: WebsiteSaveOutcome) =>
  fn(
    async (
      _shownWebsites: string[],
      _website: string,
    ): Promise<WebsiteSaveOutcome> => outcome,
  )

const meta = {
  title: 'Modals/SetWebsiteDialog',
  component: SetWebsiteDialog,
  args: {
    cardId: toRepoCardId('card-1'),
    repository: 'laststance/pandabrew',
    isCardOnBoard: true,
    websites: [],
    homepage: 'https://pandabrew.laststance.io/',
    onSave: answerWith({ status: 'stored' }),
    onClose: fn(),
  },
  tags: ['autodocs'],
} satisfies Meta<typeof SetWebsiteDialog>

export default meta
type Story = StoryObj<typeof meta>

/** The field, once the dialog has faded in. */
async function findField(): Promise<HTMLElement> {
  const field = await screen.findByRole('textbox', { name: 'Website' })
  await waitFor(async () => expect(field).toBeVisible())
  return field
}

/** Nothing is saved: the title opens the website given on GitHub. */
export const WebsiteFromGitHub: Story = {
  play: async () => {
    const field = await findField()
    await expect(field).toHaveValue('')
    await expect(field).toHaveFocus()
    await expect(field).toHaveAccessibleDescription(
      'Leave empty to use the website on GitHub: pandabrew.laststance.io',
    )
  },
}

/** Neither a saved website nor one on GitHub. */
export const NoWebsite: Story = {
  args: { homepage: null },
  play: async () => {
    await expect(await findField()).toHaveAccessibleDescription(
      'Leave empty to open the GitHub page. Refresh from GitHub looks for a website there.',
    )
  },
}

/** A repository with two Website links: an empty field leads to the second. */
export const SecondWebsiteLink: Story = {
  args: { websites: ['https://first.test/', 'https://second.test/docs'] },
  play: async () => {
    const field = await findField()
    await expect(field).toHaveValue('https://first.test/')
    await expect(field).toHaveAccessibleDescription(
      'Leave empty to use the next Website link: second.test/docs',
    )
  },
}

/** Save sends what was typed with the website it replaces, and closes. */
export const SavesAnAddress: Story = {
  args: { websites: ['https://old.test/'] },
  play: async ({ args }) => {
    const field = await findField()
    await userEvent.clear(field)
    await userEvent.type(field, 'https://new.test{Enter}')

    await expect(args.onSave).toHaveBeenCalledWith(
      ['https://old.test/'],
      'https://new.test',
    )
    await waitFor(async () => expect(args.onClose).toHaveBeenCalledOnce())
  },
}

/** The save of {@link Saving}, which the story answers when it is done. */
const heldSave = { answer: (_outcome: WebsiteSaveOutcome): void => undefined }

/** A save is on its way: nothing can be pressed, and the dialog stays open. */
export const Saving: Story = {
  args: {
    onSave: fn(
      async () =>
        new Promise<WebsiteSaveOutcome>((resolve) => {
          heldSave.answer = resolve
        }),
    ),
  },
  play: async ({ args }) => {
    const field = await findField()
    await userEvent.type(field, 'https://new.test{Enter}')

    await expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    await expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    await expect(field).toBeDisabled()
    await userEvent.keyboard('{Escape}')
    await expect(args.onClose).not.toHaveBeenCalled()

    // Act
    heldSave.answer({ status: 'stored' })

    // Assert
    await waitFor(async () => expect(args.onClose).toHaveBeenCalledOnce())
  },
}

/** The same address in another form is no change: nothing is sent. */
export const NothingChanged: Story = {
  args: { websites: ['https://old.test/'] },
  play: async ({ args }) => {
    const field = await findField()
    await userEvent.clear(field)
    await userEvent.type(field, ' https://old.test {Enter}')

    await expect(args.onSave).not.toHaveBeenCalled()
    await expect(args.onClose).toHaveBeenCalledOnce()
  },
}

/** What is wrong stands under the field, which has the focus. */
export const WrongAddress: Story = {
  play: async ({ args }) => {
    const field = await findField()
    await userEvent.type(field, 'pandabrew.laststance.io')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await expect(
      screen.getByText('URL must start with http:// or https://'),
    ).toBeVisible()
    await expect(field).toHaveFocus()
    await expect(field).toBeInvalid()
    await expect(args.onSave).not.toHaveBeenCalled()

    // It goes with the next key
    await userEvent.clear(field)
    await expect(field).toBeValid()
  },
}

/** Escape closes an untouched dialog and leaves one with a typed text open. */
export const EscapeKeepsTypedText: Story = {
  play: async ({ args }) => {
    const field = await findField()
    await userEvent.type(field, 'https://new.test')
    await userEvent.keyboard('{Escape}')
    await expect(args.onClose).not.toHaveBeenCalled()

    await userEvent.clear(field)
    await userEvent.keyboard('{Escape}')
    await expect(args.onClose).toHaveBeenCalledOnce()
  },
}

/** The server refuses: the text stays, with the reason under it. */
export const Refused: Story = {
  args: {
    onSave: answerWith({ status: 'refused', message: 'Card not found' }),
  },
  play: async ({ args }) => {
    const field = await findField()
    await userEvent.type(field, 'https://new.test{Enter}')

    await waitFor(async () =>
      expect(screen.getByText('Card not found')).toBeVisible(),
    )
    await expect(field).toHaveValue('https://new.test')
    await waitFor(async () => expect(field).toHaveFocus())
    await expect(args.onClose).not.toHaveBeenCalled()
  },
}

/**
 * An agent saved another website while the dialog was open. The first Save is
 * refused, the board brings that website, and the next Save replaces it.
 */
export const ChangedElsewhere: Story = {
  args: {
    onSave: fn(async (shownWebsites: string[]): Promise<WebsiteSaveOutcome> =>
      shownWebsites.length === 0
        ? {
            status: 'changed',
            message: 'The website was changed elsewhere. Nothing was saved.',
          }
        : { status: 'stored' },
    ),
  },
  render: function BoardWithAgent(args) {
    const [websites, setWebsites] = useState<string[]>([])
    return (
      <SetWebsiteDialog
        {...args}
        websites={websites}
        onSave={async (shownWebsites, website) => {
          const outcome = await args.onSave(shownWebsites, website)
          // The fetch of the board that follows the refusal
          if (outcome.status === 'changed') {
            setTimeout(() => setWebsites(['https://agent.test/']), 200)
          }
          return outcome
        }}
      />
    )
  },
  play: async ({ args }) => {
    const field = await findField()
    await userEvent.type(field, 'https://mine.test{Enter}')

    const save = screen.getByRole('button', { name: 'Save' })
    await waitFor(async () => expect(save).toHaveFocus())
    await waitFor(async () =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'The website was changed while this dialog was open. It is agent.test now. Save replaces it.',
      ),
    )
    await expect(field).toHaveValue('https://mine.test')

    await userEvent.click(save)
    await expect(args.onSave).toHaveBeenLastCalledWith(
      ['https://agent.test/'],
      'https://mine.test',
    )
    await waitFor(async () => expect(args.onClose).toHaveBeenCalledOnce())
  },
}

/** No answer in time: a reload is the next step. The board may bring it later. */
export const Unconfirmed: Story = {
  args: { onSave: answerWith({ status: 'unconfirmed' }) },
  render: function BoardWithLateAnswer(args) {
    const [websites, setWebsites] = useState<string[]>([])
    return (
      <>
        <SetWebsiteDialog {...args} websites={websites} />
        <button
          type="button"
          data-testid="late-answer"
          onClick={() => setWebsites(['https://new.test/'])}
        >
          The board is fetched
        </button>
      </>
    )
  },
  play: async () => {
    const field = await findField()
    await userEvent.type(field, 'https://new.test{Enter}')

    const reload = await screen.findByRole('button', { name: 'Reload page' })
    await waitFor(async () => expect(reload).toHaveFocus())
    await expect(reload).toHaveAccessibleDescription(
      'Could not confirm that the website was saved. Reload the page to see what was saved.',
    )

    // Nobody knows what a second Save would replace
    await expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await expect(field).toBeDisabled()

    // Act: behind the dialog, so no pointer reaches it
    screen.getByTestId('late-answer').click()

    // Assert
    await waitFor(async () =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'The website is saved now. You can close this dialog.',
      ),
    )
    await expect(reload).not.toBeInTheDocument()
  },
}

/**
 * The answer to a removal is lost, and the board brings the second website,
 * which is the first one now. No second Save can take that one too.
 */
export const UnconfirmedRemoval: Story = {
  args: { onSave: answerWith({ status: 'unconfirmed' }) },
  render: function BoardWithTwoWebsites(args) {
    const [websites, setWebsites] = useState([
      'https://first.test/',
      'https://second.test/',
    ])
    return (
      <>
        <SetWebsiteDialog {...args} websites={websites} />
        <button
          type="button"
          data-testid="late-answer"
          onClick={() => setWebsites(['https://second.test/'])}
        >
          The board is fetched
        </button>
      </>
    )
  },
  play: async ({ args }) => {
    const field = await findField()
    await userEvent.clear(field)
    await userEvent.type(field, '{Enter}')
    await screen.findByRole('button', { name: 'Reload page' })

    // Act
    screen.getByTestId('late-answer').click()

    // Assert
    await waitFor(async () =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'The website is saved now. You can close this dialog.',
      ),
    )
    await expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await expect(args.onSave).toHaveBeenCalledOnce()

    // Nothing typed is waiting, so Escape closes it
    await userEvent.keyboard('{Escape}')
    await expect(args.onClose).toHaveBeenCalledOnce()
  },
}

/** A fetch took the card off the board while the dialog was open. */
export const CardLeftTheBoard: Story = {
  args: { isCardOnBoard: false },
  play: async () => {
    await findField()
    await expect(screen.getByRole('status')).toHaveTextContent(
      'The card left this board while this dialog was open. Save may be refused.',
    )
  },
}
