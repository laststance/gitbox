/**
 * CopyableCode Stories
 *
 * A command of the MCP Server guide with its copy button: what the button
 * says after a copy, and what a reader is told when the browser refuses.
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { toast, Toaster } from 'sonner'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import { CopyableCode } from './CopyableCode'

const meta = {
  title: 'Docs/CopyableCode',
  component: CopyableCode,
  parameters: { layout: 'padded' },
  tags: ['autodocs'],
  args: {
    title: 'Check command',
    code: 'curl -i -X POST http://localhost:3008/api/mcp \\\n  -H "Accept: application/json, text/event-stream"',
  },
  decorators: [
    (Story) => (
      <>
        <Toaster position="bottom-right" />
        <div className="max-w-md">
          <Story />
        </div>
      </>
    ),
  ],
} satisfies Meta<typeof CopyableCode>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Puts a clipboard of the story's choice into the browser, and the browser's
 * own back afterwards. `undefined` is a page served over plain http. Toasts
 * outlive the story that raised them, so those go as well.
 */
function replaceClipboard(clipboard: Pick<Clipboard, 'writeText'> | undefined) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: clipboard,
  })
  // The own property hides the one of the prototype: removing it restores that
  return (): void => {
    Reflect.deleteProperty(navigator, 'clipboard')
    toast.dismiss()
  }
}

export const Default: Story = {}

const writeText = fn(async () => {})

/** The whole command is copied, line break included, and the button says so. */
export const CopiesTheCommand: Story = {
  beforeEach: () => replaceClipboard({ writeText }),
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(
      canvas.getByRole('button', { name: 'Copy Check command' }),
    )

    await expect(writeText).toHaveBeenCalledWith(args.code)
    await expect(
      await canvas.findByRole('button', { name: 'Copied Check command' }),
    ).toBeVisible()
    // Read out by a screen reader, which does not hear a changed label
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Check command copied',
    )
  },
}

/** A refused copy is never shown as a copy. */
export const SaysThatTheBrowserRefused: Story = {
  beforeEach: () =>
    replaceClipboard({
      writeText: async () => {
        throw new DOMException('Write permission denied.', 'NotAllowedError')
      },
    }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(
      canvas.getByRole('button', { name: 'Copy Check command' }),
    )

    await waitFor(async () =>
      expect(canvas.getByText('Failed to copy')).toBeVisible(),
    )
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
  },
}

/** A copy that fails right after one that worked takes "Copied" back. */
export const TakesCopiedBackWhenTheNextCopyFails: Story = {
  beforeEach: () =>
    replaceClipboard({
      writeText: fn(async (): Promise<void> => {
        throw new DOMException('Write permission denied.', 'NotAllowedError')
      }).mockImplementationOnce(async () => {}),
    }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      canvas.getByRole('button', { name: 'Copy Check command' }),
    )

    await userEvent.click(
      await canvas.findByRole('button', { name: 'Copied Check command' }),
    )

    // At once: the label goes back by itself after two seconds
    await waitFor(
      async () =>
        expect(
          canvas.getByRole('button', { name: 'Copy Check command' }),
        ).toBeVisible(),
      { timeout: 1000 },
    )
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
  },
}

/** A GitBox served over plain http has no clipboard at all. */
export const SaysThatThereIsNoClipboard: Story = {
  beforeEach: () => replaceClipboard(undefined),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(
      canvas.getByRole('button', { name: 'Copy Check command' }),
    )

    await waitFor(async () =>
      expect(canvas.getByText('Failed to copy')).toBeVisible(),
    )
  },
}
