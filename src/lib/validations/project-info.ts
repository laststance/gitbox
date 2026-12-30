/**
 * Project Info Validation Schemas
 *
 * Zod schemas for validating project info form inputs:
 * - Notes (rich text with Slate JSON format)
 * - Comments (plain text)
 * - Comment colors
 * - Project links with URL validation
 */

import { z } from 'zod'

import type { V1StateChoice } from '@/lib/models/domain'
import { toWebsiteUrl } from '@/lib/portfolio/to-website-url'
import { getSlateTextLength, parseSlateValue } from '@/lib/utils/slate-utils'

import { MAX_URL_LENGTH } from './url'

// ========================================
// Constants
// ========================================

/** Maximum character limit for notes (rich text) */
export const NOTE_MAX_LENGTH = 20000

/** Maximum character limit for comments (inline, Card-in-Card) */
export const COMMENT_MAX_LENGTH = 2000

/** Longest v1 definition: one sentence. `projectinfo_v1_definition_length` repeats it */
export const V1_DEFINITION_MAX_LENGTH = 280

/** Longest text of one v1 step. `projectinfo_v1_steps_are_valid` repeats it */
export const V1_STEP_MAX_LENGTH = 120

/** Most steps of a v1 plan. `projectinfo_v1_steps_are_valid` repeats it */
export const V1_STEPS_MAX = 3

/** Longest proof or release link of a v1 plan. `projectinfo_v1_links_https` repeats it */
export const V1_LINK_MAX_LENGTH = 2048

/** The states the v1 plan dialog offers, in the order of its radio buttons */
export const V1_STATE_CHOICES = [
  'draft',
  'approved',
  'done',
] as const satisfies readonly V1StateChoice[]

/** Valid comment colors (matches DB CHECK constraint) */
export const VALID_COMMENT_COLORS = [
  'neutral',
  'primary',
  'blue',
  'green',
  'amber',
  'purple',
  'rose',
  'cyan',
] as const

/** Default comment color */
export const DEFAULT_COMMENT_COLOR = 'primary' as const

// ========================================
// Text the database can store
// ========================================

/**
 * Refuses text that PostgreSQL cannot store: the character U+0000, and half of
 * a surrogate pair. An agent can send both in JSON, and so can a browser. The
 * database would refuse the whole write with an error that names no argument.
 *
 * @example
 * v1DefinitionSchema.safeParse('A user can\u0000 sign in.') // => { success: false }
 */
const isStorableText = (text: string): boolean =>
  !text.includes('\u0000') && text.isWellFormed()

const NOT_STORABLE = {
  message:
    'It has a character that cannot be stored: U+0000, or half of a surrogate pair',
}

// ========================================
// Comment Color Schema
// ========================================

/**
 * Schema for validating comment colors.
 *
 * @example
 * commentColorSchema.safeParse('primary') // => { success: true, data: 'primary' }
 * commentColorSchema.safeParse('invalid') // => { success: false }
 */
export const commentColorSchema = z.enum(VALID_COMMENT_COLORS, {
  message: 'Invalid comment color',
})

// ========================================
// Comment Visibility Schema
// ========================================

/**
 * Schema for whether a card shows the comment of its repository
 * (`projectinfo.show_comment`). `null` follows the board's setting Inline
 * Comment.
 *
 * @example
 * commentVisibilitySchema.safeParse(null)    // => { success: true, data: null }
 * commentVisibilitySchema.safeParse('false') // => { success: false }
 */
export const commentVisibilitySchema = z.boolean().nullable()

// ========================================
// Note Schema (Slate JSON with text length validation)
// ========================================

/**
 * Schema for validating note content (rich text in Slate JSON format).
 *
 * Validates the actual text length, not the JSON string length.
 * Handles both Slate JSON format and legacy plain text.
 *
 * @example
 * noteSchema.safeParse('[{"type":"p","children":[{"text":"Hello"}]}]')
 * // => { success: true }
 *
 * noteSchema.safeParse('x'.repeat(20001))
 * // => { success: false, error: 'Note must be 20000 characters or less' }
 */
export const noteSchema = z.string().superRefine((val, ctx) => {
  // parseSlateValue handles both JSON and plain text internally (never throws)
  // It converts legacy plain text to Slate paragraphs automatically
  const slateValue = parseSlateValue(val)
  const textLength = getSlateTextLength(slateValue)

  if (textLength > NOTE_MAX_LENGTH) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Note must be ${NOTE_MAX_LENGTH} characters or less`,
    })
  }
})

/**
 * Schema for the note and the links a dialog started from. They are compared
 * with the stored ones and never written, so only their shape is checked.
 *
 * @example
 * noteAndLinksSchema.safeParse({ note: '', links: [] }) // => { success: true }
 */
export const noteAndLinksSchema = z.object({
  note: z.string(),
  links: z.array(z.object({ type: z.string(), url: z.string() })),
})

/**
 * Schema for the text an agent adds to a note. It is plain text; the length of
 * the whole note is checked by the tool, which knows what is saved.
 *
 * @example
 * noteAdditionSchema.safeParse('v1 is live.\nNext: the import.') // => { success: true }
 * noteAdditionSchema.safeParse(' \n ')                          // => { success: false }
 */
export const noteAdditionSchema = z
  .string()
  .refine((text) => text.trim() !== '', { message: 'The text is empty' })
  .refine(isStorableText, NOT_STORABLE)

// ========================================
// Comment Schema
// ========================================

/**
 * Schema for validating comment content (plain text).
 *
 * @example
 * commentSchema.safeParse('Short comment') // => { success: true }
 * commentSchema.safeParse('x'.repeat(2001)) // => { success: false }
 */
export const commentSchema = z
  .string()
  .max(
    COMMENT_MAX_LENGTH,
    `Comment must be ${COMMENT_MAX_LENGTH} characters or less`,
  )
  .refine(isStorableText, NOT_STORABLE)

// ========================================
// URL Schema (for project links)
// ========================================

/**
 * Schema for validating project link URLs.
 *
 * Allows empty strings (filtered out later).
 * Validates http/https protocol and URL format.
 *
 * @example
 * projectLinkUrlSchema.safeParse('https://example.com') // => { success: true }
 * projectLinkUrlSchema.safeParse('ftp://example.com')   // => { success: false }
 * projectLinkUrlSchema.safeParse('')                     // => { success: true }
 */
export const projectLinkUrlSchema = z.string().superRefine((val, ctx) => {
  // Allow empty strings (will be filtered out)
  if (!val) return

  // Check protocol
  const urlRegex = /^https?:\/\/.+/i
  if (!urlRegex.test(val)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'URL must start with http:// or https://',
    })
    return
  }

  // Validate URL format
  try {
    new URL(val)
  } catch {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Invalid URL format',
    })
    return
  }
  // The parser above drops or encodes such a character, the database gets it
  if (!isStorableText(val)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, ...NOT_STORABLE })
  }
})

// ========================================
// Project Link Schema
// ========================================

/**
 * Schema for a single project link.
 *
 * @example
 * projectLinkSchema.safeParse({ type: 'vercel', url: 'https://vercel.com' })
 * // => { success: true }
 */
export const projectLinkSchema = z.object({
  type: z
    .string()
    .min(1, 'Link type is required')
    .refine(isStorableText, NOT_STORABLE),
  url: projectLinkUrlSchema,
})

export type ProjectLinkInput = z.infer<typeof projectLinkSchema>

/**
 * Schema for what is typed into the Set Website dialog: a trimmed address in
 * the form {@link toWebsiteUrl} writes, or `null` for an empty field.
 *
 * Stricter than {@link projectLinkUrlSchema}: the title of a card may not link
 * to an address with a user name or a password, so it would be saved and then
 * skipped. The dialog and the server ask this same schema.
 *
 * @example
 * websiteSchema.safeParse(' https://a.test ')        // => { success: true, data: 'https://a.test/' }
 * websiteSchema.safeParse('')                        // => { success: true, data: null }
 * websiteSchema.safeParse('https://me:pw@a.test')    // => { success: false }
 */
export const websiteSchema = z
  .string()
  .trim()
  .pipe(projectLinkUrlSchema)
  .transform((typedAddress, ctx) => {
    if (typedAddress === '') return null
    const website = toWebsiteUrl(typedAddress)
    if (website === null) {
      ctx.addIssue({
        code: 'custom',
        message: 'The address must not contain a user name or password.',
      })
      return z.NEVER
    }
    if (website.length > MAX_URL_LENGTH) {
      ctx.addIssue({
        code: 'custom',
        message: `URL too long (max ${MAX_URL_LENGTH} characters)`,
      })
      return z.NEVER
    }
    return website
  })

/**
 * Schema for an array of project links.
 */
export const projectLinksArraySchema = z.array(projectLinkSchema)

// ========================================
// V1 Plan Schemas
// ========================================

/**
 * Schema for the v1 definition of a repository: one sentence, stored trimmed.
 *
 * @example
 * v1DefinitionSchema.safeParse(' A user can sign in. ') // => { success: true, data: 'A user can sign in.' }
 * v1DefinitionSchema.safeParse('   ')                   // => { success: false }
 */
export const v1DefinitionSchema = z
  .string()
  .trim()
  .min(1, 'The v1 definition is empty')
  .max(
    V1_DEFINITION_MAX_LENGTH,
    `The v1 definition must be ${V1_DEFINITION_MAX_LENGTH} characters or less`,
  )
  .refine(isStorableText, NOT_STORABLE)

/**
 * Schema for the texts of the steps that are written, stored trimmed. More
 * than three steps means the v1 definition is too big. A step is addressed by
 * its text, so two steps cannot share one.
 *
 * @example
 * v1StepTextsSchema.safeParse(['README.md exists'])                     // => { success: true }
 * v1StepTextsSchema.safeParse(['README.md exists', 'README.md exists']) // => { success: false }
 */
export const v1StepTextsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, 'A step is empty')
      .max(
        V1_STEP_MAX_LENGTH,
        `A step must be ${V1_STEP_MAX_LENGTH} characters or less`,
      )
      .refine(isStorableText, NOT_STORABLE),
  )
  .max(
    V1_STEPS_MAX,
    `A v1 plan has ${V1_STEPS_MAX} steps at most: write a smaller v1 definition`,
  )
  .refine((texts) => new Set(texts).size === texts.length, {
    message: 'Two steps have the same text',
  })

/**
 * Schema for the steps as `projectinfo.v1_steps` holds them.
 *
 * @example
 * storedV1StepsSchema.parse([{ text: 'README.md exists', done: false }])
 */
export const storedV1StepsSchema = z.array(
  z.object({ text: z.string(), done: z.boolean() }),
)

/**
 * Schema for the plan a card sends back with a press: the {@link V1Plan} it
 * drew. It is compared with the stored plan and never written, so only its
 * shape is checked.
 *
 * @example
 * drawnV1PlanSchema.safeParse({ definition: 'A user can sign in.' }) // => { success: false }
 */
export const drawnV1PlanSchema = z.object({
  definition: z.string(),
  steps: storedV1StepsSchema,
  proofUrl: z.string().nullable(),
  releaseUrl: z.string().nullable(),
  approvedAt: z.string().nullable(),
  doneAt: z.string().nullable(),
})

/**
 * Schema for the proof link and the release link of a v1 plan. The card
 * prints both as the address of a link, so only `https` passes.
 * {@link projectLinkUrlSchema} also accepts `http` and an empty string.
 *
 * @example
 * v1LinkSchema.safeParse('https://github.com/laststance/gitbox/actions/runs/1') // => { success: true }
 * v1LinkSchema.safeParse('http://example.com')                                  // => { success: false }
 */
export const v1LinkSchema = z
  .string()
  .trim()
  .max(
    V1_LINK_MAX_LENGTH,
    `The link must be ${V1_LINK_MAX_LENGTH} characters or less`,
  )
  .refine(isStorableText, NOT_STORABLE)
  .refine((link) => /^https:\/\/./.test(link) && URL.canParse(link), {
    message: 'The link must be an https:// address',
  })

/**
 * Schema for the text of a v1 plan: a {@link V1Draft}, stored trimmed. The
 * MCP tool `set_v1_definition` writes one, and {@link v1PlanEditSchema} adds
 * the state the owner chooses. A plan without steps needs a proof link, which
 * the table also insists on (`projectinfo_v1_no_steps_has_proof`).
 *
 * @example
 * v1DraftSchema.safeParse({ definition: 'A user can sign in.', steps: ['README.md exists'], proofUrl: null }) // => { success: true }
 * v1DraftSchema.safeParse({ definition: 'A user can sign in.', steps: [], proofUrl: null }) // => { success: false }
 */
export const v1DraftSchema = z
  .object({
    definition: v1DefinitionSchema,
    steps: v1StepTextsSchema,
    proofUrl: v1LinkSchema.nullable(),
  })
  .refine((draft) => draft.steps.length > 0 || draft.proofUrl !== null, {
    message:
      'Without a step left, add the link to the CI run that shows it works',
    path: ['proofUrl'],
  })

/**
 * Schema for what the v1 plan dialog saves: a {@link V1PlanEdit}. The dialog
 * checks it before it sends anything, and {@link writeDrawnV1PlanCore} checks
 * it again, because a signed-in browser can send anything.
 *
 * @example
 * v1PlanEditSchema.safeParse({ definition: 'A user can sign in.', steps: ['README.md exists'], proofUrl: null, state: 'done' }) // => { success: true }
 * v1PlanEditSchema.safeParse({ definition: 'A user can sign in.', steps: ['README.md exists'], proofUrl: null, state: 'ready' }) // => { success: false }
 */
export const v1PlanEditSchema = v1DraftSchema.extend({
  state: z.enum(V1_STATE_CHOICES, { message: 'Choose a state' }),
})

// ========================================
// Legacy Links Format (backward compatibility)
// ========================================

/**
 * Old links format schema (for backward compatibility).
 * Used before the 55-preset system was implemented.
 */
const legacyLinksSchema = z.object({
  production: z.array(z.string()).optional(),
  tracking: z.array(z.string()).optional(),
  supabase: z.array(z.string()).optional(),
})

/**
 * Transform function to normalize legacy format to new format.
 */
function normalizeLegacyLinks(
  legacy: z.infer<typeof legacyLinksSchema>,
): ProjectLinkInput[] {
  const types = ['production', 'tracking', 'supabase'] as const
  return types.flatMap((type) =>
    (legacy[type] ?? []).map((url) => ({ type, url })),
  )
}

/**
 * Schema for links input that handles both old and new formats.
 * Transforms old format to new format automatically.
 *
 * @example
 * // New format (array)
 * linksInputSchema.parse([{ type: 'vercel', url: 'https://...' }])
 * // => [{ type: 'vercel', url: 'https://...' }]
 *
 * // Old format (object)
 * linksInputSchema.parse({ production: ['https://...'] })
 * // => [{ type: 'production', url: 'https://...' }]
 */
export const linksInputSchema = z
  .union([projectLinksArraySchema, legacyLinksSchema])
  .transform((val) => {
    // If it's already an array, it's new format
    if (Array.isArray(val)) {
      return val
    }
    // Otherwise, transform from legacy format
    return normalizeLegacyLinks(val)
  })

// ========================================
// Validation Helper Functions
// ========================================

interface ValidationResult {
  success: boolean
  error?: string
}

function runSchemaValidation(
  schema: z.ZodTypeAny,
  value: unknown,
): ValidationResult {
  const result = schema.safeParse(value)
  if (result.success) return { success: true }
  return { success: false, error: result.error.issues[0]?.message }
}

/** Validate note content (rich text). */
export function validateNoteWithSchema(note: string): ValidationResult {
  return runSchemaValidation(noteSchema, note)
}

/** Validate comment content (plain text). */
export function validateCommentWithSchema(comment: string): ValidationResult {
  return runSchemaValidation(commentSchema, comment)
}

/** Validate comment color. */
export function validateCommentColorWithSchema(
  color: string,
): ValidationResult {
  return runSchemaValidation(commentColorSchema, color)
}

/** Validate project link URL. */
export function validateUrlWithSchema(url: string): ValidationResult {
  return runSchemaValidation(projectLinkUrlSchema, url)
}
