/**
 * Board Validation Schemas Tests
 */

import { describe, expect, test } from 'vitest'

import {
  BOARD_NAME_MAX_LENGTH,
  boardNameSchema,
  boardIdSchema,
  boardSettingsSchema,
  renameBoardFormSchema,
  deleteBoardFormSchema,
  gridPositionSchema,
  statusListColorSchema,
  updateSettingsFormSchema,
} from '@/lib/validations/board'

describe('boardNameSchema', () => {
  test('accepts valid board name', () => {
    const result = boardNameSchema.safeParse('My Board')
    expect(result.success).toBe(true)
    expect(result.data).toBe('My Board')
  })

  test('trims whitespace from board name', () => {
    const result = boardNameSchema.safeParse('  My Board  ')
    expect(result.success).toBe(true)
    expect(result.data).toBe('My Board')
  })

  test('rejects empty string', () => {
    const result = boardNameSchema.safeParse('')
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('required')
  })

  test('rejects whitespace-only string', () => {
    const result = boardNameSchema.safeParse('   ')
    expect(result.success).toBe(false)
  })

  test(`rejects name exceeding ${BOARD_NAME_MAX_LENGTH} characters`, () => {
    const longName = 'x'.repeat(BOARD_NAME_MAX_LENGTH + 1)
    const result = boardNameSchema.safeParse(longName)
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('50')
  })

  test(`accepts name at exactly ${BOARD_NAME_MAX_LENGTH} characters`, () => {
    const maxName = 'x'.repeat(BOARD_NAME_MAX_LENGTH)
    const result = boardNameSchema.safeParse(maxName)
    expect(result.success).toBe(true)
  })
})

describe('boardIdSchema', () => {
  test('accepts valid UUID', () => {
    const result = boardIdSchema.safeParse(
      '550e8400-e29b-41d4-a716-446655440000',
    )
    expect(result.success).toBe(true)
  })

  test('rejects invalid UUID', () => {
    const result = boardIdSchema.safeParse('invalid-id')
    expect(result.success).toBe(false)
  })
})

describe('boardSettingsSchema', () => {
  // Value: protects=what the Cards tab of Board Settings saves is what the database gets; fails_when=the schema drops a field it does not know, and Save says it worked; why_new=the test here before used two fields the app never had; seam=none; no_claim=the write itself (board-settings-card-display.spec.ts)
  test('keeps every setting of the Cards tab', () => {
    // Arrange
    const settings = {
      cardDisplay: {
        showGitHubDescription: false,
        showComment: false,
        commentText: { fontSize: 'lg', fontWeight: 'semibold' },
      },
    }

    // Act
    const result = boardSettingsSchema.safeParse(settings)

    // Assert
    expect(result.data).toEqual(settings)
  })

  test('refuses a font size there is no class for', () => {
    const result = boardSettingsSchema.safeParse({
      cardDisplay: { commentText: { fontSize: 'huge' } },
    })
    expect(result.success).toBe(false)
  })

  test('accepts empty object', () => {
    const result = boardSettingsSchema.safeParse({})
    expect(result.success).toBe(true)
  })

  test('accepts partial cardDisplay settings', () => {
    const result = boardSettingsSchema.safeParse({
      cardDisplay: {
        commentText: { fontSize: 'sm' },
      },
    })
    expect(result.success).toBe(true)
  })

  test('strips unknown properties for safety', () => {
    const result = boardSettingsSchema.safeParse({
      cardDisplay: {},
      futureFeature: 'value',
    })
    expect(result.success).toBe(true)
    expect(result.data).not.toHaveProperty('futureFeature')
  })
})

describe('renameBoardFormSchema', () => {
  const validBoardId = '550e8400-e29b-41d4-a716-446655440000'

  test('accepts valid rename data', () => {
    const result = renameBoardFormSchema.safeParse({
      boardId: validBoardId,
      name: 'New Board Name',
    })
    expect(result.success).toBe(true)
  })

  test('rejects invalid board ID', () => {
    const result = renameBoardFormSchema.safeParse({
      boardId: 'invalid',
      name: 'New Name',
    })
    expect(result.success).toBe(false)
  })

  test('rejects empty name', () => {
    const result = renameBoardFormSchema.safeParse({
      boardId: validBoardId,
      name: '',
    })
    expect(result.success).toBe(false)
  })
})

describe('deleteBoardFormSchema', () => {
  test('accepts valid board ID', () => {
    const result = deleteBoardFormSchema.safeParse({
      boardId: '550e8400-e29b-41d4-a716-446655440000',
    })
    expect(result.success).toBe(true)
  })

  test('rejects invalid board ID', () => {
    const result = deleteBoardFormSchema.safeParse({
      boardId: 'not-a-uuid',
    })
    expect(result.success).toBe(false)
  })
})

describe('updateSettingsFormSchema', () => {
  const validBoardId = '550e8400-e29b-41d4-a716-446655440000'

  test('accepts valid JSON settings string', () => {
    const settings = JSON.stringify({
      cardDisplay: {
        commentText: { fontSize: 'lg', fontWeight: 'medium' },
      },
    })

    const result = updateSettingsFormSchema.safeParse({
      boardId: validBoardId,
      settings,
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.settings).toEqual({
        cardDisplay: {
          commentText: { fontSize: 'lg', fontWeight: 'medium' },
        },
      })
    }
  })

  test('accepts empty object settings', () => {
    const result = updateSettingsFormSchema.safeParse({
      boardId: validBoardId,
      settings: '{}',
    })
    expect(result.success).toBe(true)
  })

  test('rejects invalid JSON string', () => {
    const result = updateSettingsFormSchema.safeParse({
      boardId: validBoardId,
      settings: 'not valid json',
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]!.message).toContain('Invalid JSON format')
    }
  })

  test('rejects invalid settings structure', () => {
    // Create settings with invalid cardDisplay structure
    const settings = JSON.stringify({
      cardDisplay: {
        commentText: { fontSize: 'huge' }, // Invalid: no such size
      },
    })

    const result = updateSettingsFormSchema.safeParse({
      boardId: validBoardId,
      settings,
    })

    expect(result.success).toBe(false)
  })

  test('strips unknown properties in settings for safety', () => {
    const settings = JSON.stringify({
      cardDisplay: {},
      customProperty: 'value',
    })

    const result = updateSettingsFormSchema.safeParse({
      boardId: validBoardId,
      settings,
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.settings).not.toHaveProperty('customProperty')
    }
  })
})

describe('gridPositionSchema', () => {
  test('accepts a column at row 0, column 999', () => {
    // Arrange & Act
    const result = gridPositionSchema.safeParse({ gridRow: 0, gridCol: 999 })

    // Assert
    expect(result.success).toBe(true)
  })

  test('refuses a column past column 999', () => {
    // Arrange & Act
    const result = gridPositionSchema.safeParse({ gridRow: 0, gridCol: 1000 })

    // Assert
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        'A column cannot sit past row 999 or column 999.',
      )
    }
  })

  test('refuses a column past row 999', () => {
    // Arrange & Act
    const result = gridPositionSchema.safeParse({ gridRow: 1000, gridCol: 0 })

    // Assert
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        'A column cannot sit past row 999 or column 999.',
      )
    }
  })

  test('refuses a negative row', () => {
    // Arrange & Act
    const result = gridPositionSchema.safeParse({ gridRow: -1, gridCol: 0 })

    // Assert
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        'Grid row must be non-negative',
      )
    }
  })
})

describe('statusListColorSchema', () => {
  test.each(['#6B7280', '#a1b2c3', '#A1B2C3'])(
    'accepts %s, a color of six hex digits in either case',
    (color) => {
      // Arrange & Act
      const result = statusListColorSchema.safeParse(color)

      // Assert
      expect(result.success).toBe(true)
    },
  )

  // Value: protects=a column color cannot carry CSS declarations into a style attribute of the owner's page; fails_when=the pattern loses its end or its start anchor, so a value that only begins or ends as #RRGGBB passes; why_new=every refused color in the tests had no #RRGGBB in it, which a pattern without anchors refuses as well; seam=none; no_claim=the check constraint of the table and the check of create_board_with_status_lists, which e2e/logged-in/column-color-data-access.spec.ts and board-creation-data-access.spec.ts ask with the same values
  test.each([
    '#a1b2c3; position: fixed; inset: 0',
    '#a1b2c3ff',
    '#abc',
    'x#a1b2c3',
    '#a1b2c3\n',
    'red',
    '',
  ])('refuses %j, which is not exactly #RRGGBB', (color) => {
    // Arrange & Act
    const result = statusListColorSchema.safeParse(color)

    // Assert
    expect(result.success).toBe(false)
  })
})
