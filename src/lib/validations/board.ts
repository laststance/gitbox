/**
 * Board Validation Schemas
 *
 * Zod schemas for validating board-related form inputs.
 */

import { destr } from 'destr'
import { z } from 'zod'

import { PRESET_IDS } from '@/lib/constants/board-presets'
import {
  GRID_COLUMN_NON_NEGATIVE,
  GRID_POSITION_MAX,
  GRID_POSITION_REFUSED,
  GRID_ROW_NON_NEGATIVE,
} from '@/lib/constants/grid-position'
import { HEX_COLOR_CODE } from '@/lib/constants/regex'
import type {
  CardDisplaySettings,
  CommentTextSettings,
} from '@/lib/types/board-settings'

import { uuidSchema } from './common'

// ========================================
// Board Name Schema
// ========================================

/** Maximum character limit for board names */
export const BOARD_NAME_MAX_LENGTH = 50

/**
 * Schema for validating board names.
 *
 * @example
 * boardNameSchema.safeParse('My Board')    // => { success: true, data: 'My Board' }
 * boardNameSchema.safeParse('')            // => { success: false, error: ... }
 * boardNameSchema.safeParse('x'.repeat(51)) // => { success: false, error: ... }
 */
export const boardNameSchema = z
  .string()
  .trim()
  .min(1, 'Board name is required')
  .max(
    BOARD_NAME_MAX_LENGTH,
    `Board name must be ${BOARD_NAME_MAX_LENGTH} characters or less`,
  )

// ========================================
// Board Preset ID Schema
// ========================================

/**
 * Schema for validating board preset IDs.
 *
 * @example
 * presetIdSchema.safeParse('web-app')    // => { success: true, data: 'web-app' }
 * presetIdSchema.safeParse('unknown')    // => { success: false, error: ... }
 */
export const presetIdSchema = z.enum(PRESET_IDS)

// ========================================
// Created Board Schema
// ========================================

/**
 * Shape of the JSON the `create_board_with_status_lists` database function
 * returns: the new board and its columns in their order. The function builds
 * the document by hand in SQL, so nothing ties it to the TypeScript types:
 * this schema is that tie. {@link createBoardFromPreset} and
 * {@link createFirstBoardIfNeeded} check the result with it before they use it.
 *
 * @example
 * createdBoardRowSchema.safeParse({
 *   id: 'b1',
 *   name: 'Side Projects',
 *   status_lists: [{ id: 'c1', name: 'Repositories', color: '#6B7280' }],
 * }) // => { success: true, data: { id, name, status_lists } }
 * createdBoardRowSchema.safeParse({ id: 'b1', name: 'Side Projects', status_lists: [] })
 * // => { success: false, error: ... } (a board is never created without a column)
 */
export const createdBoardRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  status_lists: z
    .array(z.object({ id: z.string(), name: z.string(), color: z.string() }))
    .min(1),
})

/**
 * Shape of one column in the JSON `ensure_default_status_lists` returns.
 * The function builds the document by hand in SQL. A column that was already
 * there is returned too, so `color` and the timestamps stay nullable as the
 * table has them. {@link createDefaultStatusLists} checks the array with
 * {@link ensuredStatusListRowsSchema} before it maps the rows.
 */
const ensuredStatusListRowSchema = z.object({
  id: z.string(),
  board_id: z.string(),
  name: z.string(),
  color: z.string().nullable(),
  order: z.number(),
  grid_row: z.number(),
  grid_col: z.number(),
  created_at: z.string().nullable(),
  updated_at: z.string().nullable(),
})

/**
 * Columns `ensure_default_status_lists` returns, in grid order. Empty is
 * refused: the function either inserted columns or found some already there.
 * {@link createDefaultStatusLists} is the caller that checks this.
 *
 * @example
 * ensuredStatusListRowsSchema.safeParse([
 *   {
 *     id: 'c1',
 *     board_id: 'b1',
 *     name: 'Pending',
 *     color: '#8B7355',
 *     order: 0,
 *     grid_row: 0,
 *     grid_col: 0,
 *     created_at: '2026-01-01T00:00:00+00:00',
 *     updated_at: '2026-01-01T00:00:00+00:00',
 *   },
 * ]) // => { success: true, data: [...] }
 */
export const ensuredStatusListRowsSchema = z
  .array(ensuredStatusListRowSchema)
  .min(1)

// ========================================
// Board Subtitle Schema
// ========================================

/** Maximum character limit for board subtitles */
export const BOARD_SUBTITLE_MAX_LENGTH = 100

/**
 * Schema for validating board subtitles.
 * Allows empty string (clears subtitle) or text up to 100 chars.
 *
 * @example
 * boardSubtitleSchema.safeParse('My project board')  // => { success: true, data: 'My project board' }
 * boardSubtitleSchema.safeParse('')                   // => { success: true, data: '' }
 * boardSubtitleSchema.safeParse('x'.repeat(101))      // => { success: false, error: ... }
 */
export const boardSubtitleSchema = z
  .string()
  .trim()
  .max(
    BOARD_SUBTITLE_MAX_LENGTH,
    `Subtitle must be ${BOARD_SUBTITLE_MAX_LENGTH} characters or less`,
  )

// ========================================
// Board ID Schema
// ========================================

/**
 * Schema for validating board IDs (UUID v4).
 *
 * @example
 * boardIdSchema.safeParse('550e8400-e29b-41d4-a716-446655440000') // => { success: true }
 * boardIdSchema.safeParse('invalid')                              // => { success: false }
 */
export const boardIdSchema = uuidSchema

// ========================================
// Board Settings Schema
// ========================================

/**
 * Schema for card display settings within board settings: the fields of
 * {@link CardDisplaySettings}, each of them optional.
 *
 * `satisfies` holds the two together. A field the schema does not know is
 * dropped without a word, and Save answers that it worked: the switches and
 * the text choices of the Cards tab were lost that way at every reload.
 */
const cardDisplaySettingsSchema = z.object({
  showGitHubDescription: z.boolean().optional(),
  showComment: z.boolean().optional(),
  commentText: z
    .object({
      fontSize: z.enum(['sm', 'base', 'lg']).optional(),
      fontWeight: z.enum(['normal', 'medium', 'semibold']).optional(),
    } satisfies Record<keyof CommentTextSettings, z.ZodType>)
    .optional(),
} satisfies Record<keyof CardDisplaySettings, z.ZodType>)

/**
 * Schema for validating board settings.
 * Unknown properties are stripped for security (prevents arbitrary JSON injection).
 *
 * @example
 * boardSettingsSchema.safeParse({ cardDisplay: { showComment: false } })
 * // => { success: true }
 */
export const boardSettingsSchema = z.object({
  cardDisplay: cardDisplaySettingsSchema.optional(),
  showSubtitle: z.boolean().optional(),
})

// ========================================
// StatusList Schemas (P2-1, P2-4)
// ========================================

/** Maximum character limit for status list names */
export const STATUS_LIST_NAME_MAX_LENGTH = 50

/**
 * Schema for validating status list names.
 *
 * @example
 * statusListNameSchema.safeParse('In Progress') // => { success: true }
 * statusListNameSchema.safeParse('')             // => { success: false }
 */
export const statusListNameSchema = z
  .string()
  .trim()
  .min(1, 'Column name is required')
  .max(
    STATUS_LIST_NAME_MAX_LENGTH,
    `Column name must be ${STATUS_LIST_NAME_MAX_LENGTH} characters or less`,
  )

/**
 * Schema for validating status list color (hex format).
 *
 * @example
 * statusListColorSchema.safeParse('#6B7280') // => { success: true }
 * statusListColorSchema.safeParse('red')     // => { success: false }
 */
export const statusListColorSchema = z
  .string()
  .regex(HEX_COLOR_CODE, 'Color must be a valid hex color (e.g., #6B7280)')

/**
 * Schema for validating grid positions.
 *
 * The upper bound is {@link GRID_POSITION_MAX}, the same one the table
 * enforces with `statuslist_grid_position_bounds`. A column past it makes the
 * board page build a drop zone per cell out to that column.
 *
 * @example
 * gridPositionSchema.safeParse({ gridRow: 0, gridCol: 3 }) // => { success: true }
 * gridPositionSchema.safeParse({ gridRow: -1, gridCol: 0 }) // => { success: false }
 * gridPositionSchema.safeParse({ gridRow: 0, gridCol: 1000 }) // => { success: false }
 */
export const gridPositionSchema = z.object({
  gridRow: z
    .number()
    .int()
    .min(0, GRID_ROW_NON_NEGATIVE)
    .max(GRID_POSITION_MAX, GRID_POSITION_REFUSED),
  gridCol: z
    .number()
    .int()
    .min(0, GRID_COLUMN_NON_NEGATIVE)
    .max(GRID_POSITION_MAX, GRID_POSITION_REFUSED),
})

// ========================================
// Board Position Schema
// ========================================

/**
 * Schema for validating a single board position update.
 *
 * @example
 * boardPositionUpdateSchema.safeParse({ id: 'uuid', position: 0 }) // => { success: true }
 * boardPositionUpdateSchema.safeParse({ id: 'uuid', position: -1 }) // => { success: false }
 */
export const boardPositionUpdateSchema = z.object({
  // Use lenient UUID regex instead of z.string().uuid() which rejects
  // test seed UUIDs (version byte 0 not in RFC 4122 [1-8] range)
  id: z
    .string()
    .regex(
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/,
      'Invalid ID format',
    ),
  position: z.number().int().min(0, 'Position must be non-negative'),
})

/**
 * Schema for validating a batch of board position updates.
 *
 * @example
 * boardPositionUpdatesSchema.safeParse([
 *   { id: 'uuid-1', position: 0 },
 *   { id: 'uuid-2', position: 1 },
 * ]) // => { success: true }
 */
export const boardPositionUpdatesSchema = z
  .array(boardPositionUpdateSchema)
  .min(1, 'At least one position update is required')

// ========================================
// Form Schemas for Server Actions
// ========================================

/**
 * Schema for rename board form data.
 *
 * @example
 * renameBoardFormSchema.safeParse({ boardId: 'uuid', name: 'New Name' })
 */
export const renameBoardFormSchema = z.object({
  boardId: boardIdSchema,
  name: boardNameSchema,
})

/**
 * Schema for delete board form data.
 *
 * @example
 * deleteBoardFormSchema.safeParse({ boardId: 'uuid' })
 */
export const deleteBoardFormSchema = z.object({
  boardId: boardIdSchema,
})

/**
 * Schema for update settings form data.
 *
 * @example
 * updateSettingsFormSchema.safeParse({ boardId: 'uuid', settings: '{"cardDisplay":{}}' })
 */
export const updateSettingsFormSchema = z.object({
  boardId: boardIdSchema,
  settings: z.string().transform((val, ctx) => {
    const parsed = destr(val)
    if (typeof parsed === 'string') {
      // destr returns original string on invalid JSON
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid JSON format',
      })
      return z.NEVER
    }
    const result = boardSettingsSchema.safeParse(parsed)
    if (!result.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: result.error.issues.map((i) => i.message).join(', '),
      })
      return z.NEVER
    }
    return result.data
  }),
})
