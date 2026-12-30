/**
 * Unit Tests: InlineEditableText
 *
 * @see src/components/ui/inline-editable-text.tsx
 */

import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

import { InlineEditableText } from '@/components/ui/inline-editable-text'

// Value: protects=the heading of a board is announced with the name of the board, and who speaks to the computer can press what is on the screen; fails_when=the name of the part hides its text, as "Edit Board title" did; why_new=issue #486, found with axe; seam=none; no_claim=how a screen reader says it
test('is announced with the text it shows', () => {
  render(
    <>
      <InlineEditableText
        value="Side projects"
        onSave={vi.fn()}
        as="h1"
        ariaLabel="Board title"
      />
      <InlineEditableText
        value=""
        onSave={vi.fn()}
        as="p"
        ariaLabel="Board subtitle"
        placeholder="Add a subtitle..."
      />
    </>,
  )

  expect(
    screen.getByRole('heading', { name: 'Edit Board title: Side projects' }),
  ).toBeVisible()
  expect(
    screen.getByRole('button', {
      name: 'Edit Board subtitle: Add a subtitle...',
    }),
  ).toBeVisible()
})
