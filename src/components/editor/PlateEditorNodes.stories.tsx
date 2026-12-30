/**
 * PlateEditor Node Stories
 *
 * Stories that exercise specific Plate node components:
 * - BlockquoteElement (blockquote-node.tsx)
 * - CodeLeaf (code-node.tsx)
 * - HighlightLeaf (highlight-node.tsx)
 * - HrElement (hr-node.tsx)
 * - KbdLeaf (kbd-node.tsx)
 * - LinkElement (link-node.tsx)
 * - HeadingElement (heading-node.tsx)
 * - CodeBlockElement (code-block-node.tsx)
 */

import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'

import { PlateEditor } from './PlateEditor'

const meta = {
  title: 'Editor/PlateEditorNodes',
  component: PlateEditor,
  parameters: {
    layout: 'padded',
  },
  tags: ['autodocs'],
} satisfies Meta<typeof PlateEditor>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Renders a blockquote element - tests BlockquoteElement component
 */
export const Blockquote: Story = {
  args: {
    initialValue: JSON.stringify([
      {
        type: 'blockquote',
        children: [
          {
            text: 'This is a blockquote. It should have a left border and italic styling.',
          },
        ],
      },
      {
        type: 'p',
        children: [{ text: 'Regular paragraph after blockquote.' }],
      },
    ]),
    minHeight: '200px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Check that blockquote element is rendered
    await waitFor(() => {
      const blockquote = canvasElement.querySelector('blockquote')
      expect(blockquote).toBeInTheDocument()
    })
  },
}

/**
 * Renders inline code - tests CodeLeaf component
 */
export const InlineCode: Story = {
  args: {
    initialValue: JSON.stringify([
      {
        type: 'p',
        children: [
          { text: 'Here is some ' },
          { text: 'inline code', code: true },
          { text: ' in a paragraph.' },
        ],
      },
    ]),
    minHeight: '200px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Check that code element is rendered
    await waitFor(() => {
      const codeElement = canvasElement.querySelector('code')
      expect(codeElement).toBeInTheDocument()
    })
  },
}

/**
 * Renders highlighted text - tests HighlightLeaf component
 */
export const HighlightedText: Story = {
  args: {
    initialValue: JSON.stringify([
      {
        type: 'p',
        children: [
          { text: 'This text is ' },
          { text: 'highlighted', highlight: true },
          { text: ' using the highlight leaf.' },
        ],
      },
    ]),
    minHeight: '200px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Check that mark (highlight) element is rendered
    await waitFor(() => {
      const markElement = canvasElement.querySelector('mark')
      expect(markElement).toBeInTheDocument()
    })
  },
}

/**
 * Renders horizontal rule - tests HrElement component
 */
export const HorizontalRule: Story = {
  args: {
    initialValue: JSON.stringify([
      {
        type: 'p',
        children: [{ text: 'Content before horizontal rule' }],
      },
      {
        type: 'hr',
        children: [{ text: '' }],
      },
      {
        type: 'p',
        children: [{ text: 'Content after horizontal rule' }],
      },
    ]),
    minHeight: '200px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Check that hr element is rendered
    await waitFor(() => {
      const hrElement = canvasElement.querySelector('hr')
      expect(hrElement).toBeInTheDocument()
    })
  },
}

/**
 * Renders keyboard shortcut styling - tests KbdLeaf component
 */
export const KeyboardShortcut: Story = {
  args: {
    initialValue: JSON.stringify([
      {
        type: 'p',
        children: [
          { text: 'Press ' },
          { text: 'Ctrl', kbd: true },
          { text: ' + ' },
          { text: 'S', kbd: true },
          { text: ' to save.' },
        ],
      },
    ]),
    minHeight: '200px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Check that kbd elements are rendered
    await waitFor(() => {
      const kbdElements = canvasElement.querySelectorAll('kbd')
      expect(kbdElements.length).toBeGreaterThan(0)
    })
  },
}

/** Opens the editor of a story and puts the cursor into its first line. */
async function enterNote(canvasElement: HTMLElement): Promise<HTMLElement> {
  const editor = await waitFor(() => {
    const found = canvasElement.querySelector<HTMLElement>(
      '[data-slate-editor="true"]',
    )
    expect(found).toBeVisible()
    return found!
  })
  await userEvent.click(editor)
  await waitFor(async () => expect(editor).toHaveFocus())
  return editor
}

/** A block that is chosen takes the place of the line, and typing goes on. */
export const HeadingFromTheSlashMenu: Story = {
  args: { minHeight: '200px' },
  play: async ({ canvasElement }) => {
    const editor = await enterNote(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.keyboard('/')
    await waitFor(async () =>
      expect(page.getByRole('option', { name: 'Heading 1' })).toBeVisible(),
    )

    await userEvent.click(page.getByRole('option', { name: 'Heading 1' }))

    await waitFor(async () =>
      expect(within(editor).getByRole('heading', { level: 1 })).toBeVisible(),
    )
    await expect(editor).toHaveFocus()
  },
}

/**
 * The note stands in a dialog, which takes the presses, the wheel and a finger
 * from everything outside of it. The menu is drawn outside. A press on what
 * takes none is an error of `userEvent`.
 */
export const SlashMenuInADialog: Story = {
  args: { minHeight: '200px' },
  render: (args) => (
    <Dialog open>
      <DialogContent>
        <DialogTitle>Project Note</DialogTitle>
        <DialogDescription>A note in its dialog</DialogDescription>
        <PlateEditor {...args} />
      </DialogContent>
    </Dialog>
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    const editor = await enterNote(
      await page.findByRole('dialog', { name: 'Project Note' }),
    )
    await userEvent.keyboard('/')
    const option = await page.findByRole('option', { name: 'Heading 1' })

    // Not stopped: the menu scrolls
    await expect(fireEvent.wheel(option, { deltaY: 100 })).toBe(true)
    await expect(
      fireEvent.touchMove(option, {
        touches: [new Touch({ identifier: 0, target: option })],
      }),
    ).toBe(true)
    await userEvent.click(option)

    await waitFor(async () =>
      expect(within(editor).getByRole('heading', { level: 1 })).toBeVisible(),
    )
    await expect(editor).toHaveFocus()
  },
}

/** Escape in the field for the address of a link closes the field. */
export const EscapeInTheLinkField: Story = {
  args: {
    initialValue: JSON.stringify([
      { type: 'p', children: [{ text: 'GitBox' }] },
    ]),
    minHeight: '200px',
  },
  play: async ({ canvasElement }) => {
    const editor = await enterNote(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const { userAgent } = canvasElement.ownerDocument.defaultView!.navigator
    const mod = /Mac OS X/.test(userAgent) ? 'Meta' : 'Control'
    await userEvent.keyboard(`{${mod}>}a{/${mod}}`)
    await userEvent.keyboard(`{${mod}>}k{/${mod}}`)
    await waitFor(async () =>
      expect(page.getByPlaceholderText('Paste link')).toHaveFocus(),
    )

    await userEvent.keyboard('{Escape}')

    await waitFor(async () =>
      expect(page.queryByPlaceholderText('Paste link')).toBeNull(),
    )
    await waitFor(async () => expect(editor).toHaveFocus())
    await expect(editor).toHaveTextContent('GitBox')
  },
}

/**
 * Renders a link element - tests LinkElement component
 * Note: Link elements are inline elements within paragraphs
 */
export const Link: Story = {
  args: {
    initialValue: JSON.stringify([
      {
        type: 'p',
        children: [
          { text: 'Click here to visit ' },
          {
            type: 'a',
            url: 'https://github.com/laststance/gitbox',
            children: [{ text: 'GitBox on GitHub' }],
          },
          { text: ' for more info.' },
        ],
      },
    ]),
    minHeight: '200px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Check that link element is rendered
    await waitFor(() => {
      const linkElement = canvasElement.querySelector('a[href]')
      expect(linkElement).toBeInTheDocument()
      expect(linkElement?.getAttribute('href')).toBe(
        'https://github.com/laststance/gitbox',
      )
    })
    // Test mouseOver handler (line 31 in link-node.tsx)
    const linkElement = canvasElement.querySelector('a[href]')
    if (linkElement) {
      linkElement.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    }
  },
}

/**
 * Renders all heading levels - tests HeadingElement component
 */
export const Headings: Story = {
  args: {
    initialValue: JSON.stringify([
      { type: 'h1', children: [{ text: 'Heading Level 1' }] },
      { type: 'h2', children: [{ text: 'Heading Level 2' }] },
      { type: 'h3', children: [{ text: 'Heading Level 3' }] },
      { type: 'h4', children: [{ text: 'Heading Level 4' }] },
      { type: 'h5', children: [{ text: 'Heading Level 5' }] },
      { type: 'h6', children: [{ text: 'Heading Level 6' }] },
      { type: 'p', children: [{ text: 'Regular paragraph' }] },
    ]),
    minHeight: '300px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Check that heading elements are rendered
    await waitFor(() => {
      expect(canvasElement.querySelector('h1')).toBeInTheDocument()
      expect(canvasElement.querySelector('h2')).toBeInTheDocument()
      expect(canvasElement.querySelector('h3')).toBeInTheDocument()
    })
  },
}

/**
 * Renders code block - tests CodeBlockElement component
 */
export const CodeBlock: Story = {
  args: {
    initialValue: JSON.stringify([
      {
        type: 'p',
        children: [{ text: 'Here is a code example:' }],
      },
      {
        type: 'code_block',
        lang: 'typescript',
        children: [
          {
            type: 'code_line',
            children: [{ text: 'function hello() {' }],
          },
          {
            type: 'code_line',
            children: [{ text: '  console.log("Hello World");' }],
          },
          {
            type: 'code_line',
            children: [{ text: '}' }],
          },
        ],
      },
    ]),
    minHeight: '250px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Check that code block container is rendered
    await waitFor(() => {
      const preElement = canvasElement.querySelector('pre')
      expect(preElement).toBeInTheDocument()
    })
  },
}

/**
 * Mixed content with multiple node types
 */
export const MixedContent: Story = {
  args: {
    initialValue: JSON.stringify([
      { type: 'h1', children: [{ text: 'Documentation Title' }] },
      {
        type: 'p',
        children: [
          { text: 'This is a paragraph with ' },
          { text: 'bold', bold: true },
          { text: ', ' },
          { text: 'italic', italic: true },
          { text: ', and ' },
          { text: 'inline code', code: true },
          { text: '.' },
        ],
      },
      {
        type: 'blockquote',
        children: [{ text: 'Important quote to remember' }],
      },
      {
        type: 'p',
        children: [
          { text: 'Use keyboard shortcut ' },
          { text: 'Cmd', kbd: true },
          { text: '+' },
          { text: 'K', kbd: true },
          { text: ' to open command palette.' },
        ],
      },
      { type: 'hr', children: [{ text: '' }] },
      {
        type: 'code_block',
        lang: 'javascript',
        children: [
          { type: 'code_line', children: [{ text: '// Example code' }] },
          { type: 'code_line', children: [{ text: 'const x = 42;' }] },
        ],
      },
    ]),
    minHeight: '400px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Verify multiple node types are rendered
    await waitFor(() => {
      expect(canvasElement.querySelector('h1')).toBeInTheDocument()
      expect(canvasElement.querySelector('blockquote')).toBeInTheDocument()
      expect(canvasElement.querySelector('hr')).toBeInTheDocument()
    })
  },
}

/**
 * Table content - tests table node component
 */
export const Table: Story = {
  args: {
    initialValue: JSON.stringify([
      { type: 'p', children: [{ text: 'Here is a table:' }] },
      {
        type: 'table',
        children: [
          {
            type: 'tr',
            children: [
              {
                type: 'th',
                children: [{ type: 'p', children: [{ text: 'Header 1' }] }],
              },
              {
                type: 'th',
                children: [{ type: 'p', children: [{ text: 'Header 2' }] }],
              },
            ],
          },
          {
            type: 'tr',
            children: [
              {
                type: 'td',
                children: [{ type: 'p', children: [{ text: 'Cell 1' }] }],
              },
              {
                type: 'td',
                children: [{ type: 'p', children: [{ text: 'Cell 2' }] }],
              },
            ],
          },
        ],
      },
    ]),
    minHeight: '250px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    await waitFor(() => {
      const tableElement = canvasElement.querySelector('table')
      expect(tableElement).toBeInTheDocument()
    })
  },
}

/**
 * Todo list - tests BlockList/TodoLi/TodoMarker components
 */
export const TodoList: Story = {
  args: {
    initialValue: JSON.stringify([
      { type: 'p', children: [{ text: 'My Todo List:' }] },
      {
        type: 'p',
        listStyleType: 'todo',
        indent: 1,
        checked: false,
        children: [{ text: 'Complete unit tests' }],
      },
      {
        type: 'p',
        listStyleType: 'todo',
        indent: 1,
        checked: true,
        children: [{ text: 'Write documentation' }],
      },
      {
        type: 'p',
        listStyleType: 'todo',
        indent: 1,
        checked: false,
        children: [{ text: 'Review pull request' }],
      },
    ]),
    minHeight: '250px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Check that todo list items are rendered
    await waitFor(() => {
      const listItems = canvasElement.querySelectorAll('li')
      expect(listItems.length).toBeGreaterThan(0)
    })
    // Check that checkboxes are rendered
    await waitFor(() => {
      const checkboxes = canvasElement.querySelectorAll('[role="checkbox"]')
      expect(checkboxes.length).toBeGreaterThan(0)
    })
  },
}

/**
 * Ordered list - tests list with decimal style
 */
export const OrderedList: Story = {
  args: {
    initialValue: JSON.stringify([
      { type: 'p', children: [{ text: 'Steps to follow:' }] },
      {
        type: 'p',
        listStyleType: 'decimal',
        indent: 1,
        listStart: 1,
        children: [{ text: 'First step' }],
      },
      {
        type: 'p',
        listStyleType: 'decimal',
        indent: 1,
        listStart: 2,
        children: [{ text: 'Second step' }],
      },
      {
        type: 'p',
        listStyleType: 'decimal',
        indent: 1,
        listStart: 3,
        children: [{ text: 'Third step' }],
      },
    ]),
    minHeight: '250px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Check that ordered list is rendered
    await waitFor(() => {
      const olElement = canvasElement.querySelector('ol')
      expect(olElement).toBeInTheDocument()
    })
  },
}

/**
 * Unordered list - tests list with disc style
 */
export const UnorderedList: Story = {
  args: {
    initialValue: JSON.stringify([
      { type: 'p', children: [{ text: 'Features:' }] },
      {
        type: 'p',
        listStyleType: 'disc',
        indent: 1,
        children: [{ text: 'Fast performance' }],
      },
      {
        type: 'p',
        listStyleType: 'disc',
        indent: 1,
        children: [{ text: 'Easy to use' }],
      },
      {
        type: 'p',
        listStyleType: 'disc',
        indent: 1,
        children: [{ text: 'Well documented' }],
      },
    ]),
    minHeight: '250px',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => {
      expect(canvas.getByTestId('plate-editor')).toBeInTheDocument()
    })
    // Check that unordered list is rendered
    await waitFor(() => {
      const ulElement = canvasElement.querySelector('ul')
      expect(ulElement).toBeInTheDocument()
    })
  },
}
