/**
 * Unit Tests: what Hide Comment and Show Comment store for a card
 *
 * A card that agrees with its board stores nothing of its own, so a later
 * change of the board setting Inline Comment still reaches it.
 */

import { describe, expect, test } from 'vitest'

import { showCommentAfterPress } from '@/lib/utils/show-comment-after-press'

describe('showCommentAfterPress', () => {
  test.each([
    {
      press: 'Hide Comment',
      board: 'shows',
      isShownNow: true,
      isShownByBoard: true,
      stored: false,
    },
    {
      press: 'Show Comment',
      board: 'shows',
      isShownNow: false,
      isShownByBoard: true,
      stored: null,
    },
    {
      press: 'Show Comment',
      board: 'hides',
      isShownNow: false,
      isShownByBoard: false,
      stored: true,
    },
    {
      press: 'Hide Comment',
      board: 'hides',
      isShownNow: true,
      isShownByBoard: false,
      stored: null,
    },
  ])(
    '$press on a board that $board comments stores $stored',
    ({ isShownNow, isShownByBoard, stored }) => {
      expect(showCommentAfterPress(isShownNow, isShownByBoard)).toBe(stored)
    },
  )
})
