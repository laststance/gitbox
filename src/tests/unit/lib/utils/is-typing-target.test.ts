/**
 * Unit Tests: isTypingTarget()
 *
 * A bare letter is a shortcut on the page and text in a field.
 *
 * @see src/lib/utils/is-typing-target.ts
 */

import { describe, expect, test } from 'vitest'

import { isTypingTarget } from '@/lib/utils/is-typing-target'

describe('isTypingTarget()', () => {
  test.each(['input', 'textarea', 'select'])(
    'a key in a %s is text',
    (tagName) => {
      expect(isTypingTarget(document.createElement(tagName))).toBe(true)
    },
  )

  test.each(['div', 'button', 'a'])(
    'a key on a %s is a shortcut',
    (tagName) => {
      expect(isTypingTarget(document.createElement(tagName))).toBe(false)
    },
  )

  test('a key on the window or on nothing is a shortcut', () => {
    expect(isTypingTarget(window)).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })
})
