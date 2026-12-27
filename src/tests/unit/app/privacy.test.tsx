/**
 * Unit Tests: what the privacy policy says is stored
 *
 * It said that only public repository names are stored (#254).
 *
 * @see src/app/privacy/page.tsx
 */

import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'

import PrivacyPage from '@/app/privacy/page'

test('names what is stored about repositories, private ones included', () => {
  // Act
  render(<PrivacyPage />)
  const stored = screen
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '')

  // Assert
  expect(
    stored.find((text) => text.startsWith('GitHub Repository Data:')),
  ).toMatch(/repositories you add to boards, private ones included/)
  expect(stored.find((text) => text.startsWith('Repository Inbox:'))).toMatch(
    /stage, priority and next action .* with its GitHub id, private repositories included/,
  )
  expect(document.body).not.toHaveTextContent('Public repository names')
})
