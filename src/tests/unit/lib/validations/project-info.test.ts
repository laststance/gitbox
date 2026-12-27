/**
 * Project Info Validation Schemas Tests
 */

import { describe, expect, test } from 'vitest'

import {
  NOTE_MAX_LENGTH,
  COMMENT_MAX_LENGTH,
  VALID_COMMENT_COLORS,
  noteSchema,
  commentSchema,
  commentColorSchema,
  projectLinkUrlSchema,
  projectLinkSchema,
  linksInputSchema,
  validateNoteWithSchema,
  validateCommentWithSchema,
  validateCommentColorWithSchema,
  validateUrlWithSchema,
  v1DefinitionSchema,
  v1DraftSchema,
  v1LinkSchema,
  v1StepTextsSchema,
} from '@/lib/validations/project-info'

describe('noteSchema', () => {
  test('accepts valid short note', () => {
    const result = noteSchema.safeParse('A simple note')
    expect(result.success).toBe(true)
  })

  test('accepts empty string', () => {
    const result = noteSchema.safeParse('')
    expect(result.success).toBe(true)
  })

  test('accepts valid Slate JSON format', () => {
    const slateJson = JSON.stringify([
      { type: 'p', children: [{ text: 'Hello World' }] },
    ])
    const result = noteSchema.safeParse(slateJson)
    expect(result.success).toBe(true)
  })

  test(`rejects note exceeding ${NOTE_MAX_LENGTH} characters (plain text)`, () => {
    const longNote = 'x'.repeat(NOTE_MAX_LENGTH + 1)
    const result = noteSchema.safeParse(longNote)
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('20000')
  })

  test(`accepts note at exactly ${NOTE_MAX_LENGTH} characters`, () => {
    const maxNote = 'x'.repeat(NOTE_MAX_LENGTH)
    const result = noteSchema.safeParse(maxNote)
    expect(result.success).toBe(true)
  })

  test('rejects note exceeding max length (Slate JSON format)', () => {
    // Create a Slate value with too much text
    const longText = 'x'.repeat(NOTE_MAX_LENGTH + 1)
    const slateJson = JSON.stringify([
      { type: 'p', children: [{ text: longText }] },
    ])
    const result = noteSchema.safeParse(slateJson)
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('20000')
  })

  test('handles invalid JSON array (converted to plain text by parseSlateValue)', () => {
    // String that starts with [ but is invalid JSON
    // parseSlateValue handles this internally by converting to plain text
    const invalidJson = '[invalid json'
    const result = noteSchema.safeParse(invalidJson)
    expect(result.success).toBe(true) // Valid because it's converted to a paragraph
  })

  test('accepts plain text that exceeds max length after paragraph conversion', () => {
    // Plain text gets converted to paragraphs by parseSlateValue
    // Length is calculated from actual text content
    const plainTextTooLong = 'a'.repeat(NOTE_MAX_LENGTH + 1)
    const result = noteSchema.safeParse(plainTextTooLong)
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('20000')
  })
})

describe('commentSchema', () => {
  test('accepts valid comment', () => {
    const result = commentSchema.safeParse('A simple comment')
    expect(result.success).toBe(true)
  })

  test('accepts empty string', () => {
    const result = commentSchema.safeParse('')
    expect(result.success).toBe(true)
  })

  test(`rejects comment exceeding ${COMMENT_MAX_LENGTH} characters`, () => {
    const longComment = 'x'.repeat(COMMENT_MAX_LENGTH + 1)
    const result = commentSchema.safeParse(longComment)
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('2000')
  })
})

describe('commentColorSchema', () => {
  test.each(VALID_COMMENT_COLORS)('accepts valid color: %s', (color) => {
    const result = commentColorSchema.safeParse(color)
    expect(result.success).toBe(true)
    expect(result.data).toBe(color)
  })

  test('rejects invalid color', () => {
    const result = commentColorSchema.safeParse('invalid-color')
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('Invalid')
  })
})

describe('projectLinkUrlSchema', () => {
  test('accepts valid https URL', () => {
    const result = projectLinkUrlSchema.safeParse('https://example.com')
    expect(result.success).toBe(true)
  })

  test('accepts valid http URL', () => {
    const result = projectLinkUrlSchema.safeParse('http://localhost:3000')
    expect(result.success).toBe(true)
  })

  test('accepts the protocol in capitals, as the field of the note dialog does', () => {
    const result = projectLinkUrlSchema.safeParse('HTTPS://example.com')
    expect(result.success).toBe(true)
  })

  test('accepts empty string (filtered out later)', () => {
    const result = projectLinkUrlSchema.safeParse('')
    expect(result.success).toBe(true)
  })

  test('rejects URL without protocol', () => {
    const result = projectLinkUrlSchema.safeParse('example.com')
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('http')
  })

  test('rejects malformed URL', () => {
    const result = projectLinkUrlSchema.safeParse('https://')
    expect(result.success).toBe(false)
  })

  test('rejects URL with valid protocol but invalid format', () => {
    // URL has http:// but the rest is malformed enough to fail URL constructor
    const result = projectLinkUrlSchema.safeParse('https://[invalid')
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('Invalid URL')
  })
})

describe('projectLinkSchema', () => {
  test('accepts valid link', () => {
    const result = projectLinkSchema.safeParse({
      type: 'vercel',
      url: 'https://vercel.com/my-project',
    })
    expect(result.success).toBe(true)
  })

  test('rejects missing type', () => {
    const result = projectLinkSchema.safeParse({
      type: '',
      url: 'https://example.com',
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('required')
  })
})

describe('linksInputSchema', () => {
  test('accepts new format (array)', () => {
    const result = linksInputSchema.safeParse([
      { type: 'vercel', url: 'https://vercel.com' },
      { type: 'sentry', url: 'https://sentry.io' },
    ])
    expect(result.success).toBe(true)
    expect(result.data).toHaveLength(2)
  })

  test('transforms old format (object) to new format', () => {
    const result = linksInputSchema.safeParse({
      production: ['https://prod.example.com'],
      tracking: ['https://analytics.example.com'],
    })
    expect(result.success).toBe(true)
    expect(result.data).toEqual([
      { type: 'production', url: 'https://prod.example.com' },
      { type: 'tracking', url: 'https://analytics.example.com' },
    ])
  })

  test('handles old format with supabase category', () => {
    const result = linksInputSchema.safeParse({
      supabase: ['https://supabase.com/dashboard'],
    })
    expect(result.success).toBe(true)
    expect(result.data).toEqual([
      { type: 'supabase', url: 'https://supabase.com/dashboard' },
    ])
  })

  test('accepts empty array', () => {
    const result = linksInputSchema.safeParse([])
    expect(result.success).toBe(true)
    expect(result.data).toEqual([])
  })
})

describe('validateNoteWithSchema', () => {
  test('returns success for valid note', () => {
    const result = validateNoteWithSchema('Valid note')
    expect(result.success).toBe(true)
    expect(result.error).toBeUndefined()
  })

  test('returns error for invalid note', () => {
    const result = validateNoteWithSchema('x'.repeat(NOTE_MAX_LENGTH + 1))
    expect(result.success).toBe(false)
    expect(result.error).toBeDefined()
  })
})

describe('validateCommentWithSchema', () => {
  test('returns success for valid comment', () => {
    const result = validateCommentWithSchema('Valid comment')
    expect(result.success).toBe(true)
  })

  test('returns error for invalid comment', () => {
    const result = validateCommentWithSchema('x'.repeat(COMMENT_MAX_LENGTH + 1))
    expect(result.success).toBe(false)
    expect(result.error).toBeDefined()
  })
})

describe('validateCommentColorWithSchema', () => {
  test('returns success for valid color', () => {
    const result = validateCommentColorWithSchema('primary')
    expect(result.success).toBe(true)
  })

  test('returns error for invalid color', () => {
    const result = validateCommentColorWithSchema('invalid')
    expect(result.success).toBe(false)
    expect(result.error).toBeDefined()
  })
})

describe('validateUrlWithSchema', () => {
  test('returns success for valid URL', () => {
    const result = validateUrlWithSchema('https://example.com')
    expect(result.success).toBe(true)
  })

  test('returns error for invalid URL', () => {
    const result = validateUrlWithSchema('not-a-url')
    expect(result.success).toBe(false)
    expect(result.error).toBeDefined()
  })
})

describe('v1DefinitionSchema', () => {
  test('keeps a sentence of 280 characters, without the spaces around it', () => {
    const sentence = `${'a'.repeat(279)}.`
    const result = v1DefinitionSchema.safeParse(`  ${sentence}\n`)
    expect(result.data).toBe(sentence)
  })

  test.each([
    { definition: 'a'.repeat(281), message: '280 characters or less' },
    { definition: '   ', message: 'The v1 definition is empty' },
  ])('refuses a definition: $message', ({ definition, message }) => {
    const result = v1DefinitionSchema.safeParse(definition)
    expect(result.error?.issues[0]?.message).toContain(message)
  })
})

describe('v1StepTextsSchema', () => {
  test('accepts no step at all', () => {
    expect(v1StepTextsSchema.safeParse([]).data).toEqual([])
  })

  test('keeps three steps in their order, without the spaces around them', () => {
    const result = v1StepTextsSchema.safeParse([
      ' README.md exists ',
      's'.repeat(120),
      'pnpm test passes',
    ])
    expect(result.data).toEqual([
      'README.md exists',
      's'.repeat(120),
      'pnpm test passes',
    ])
  })

  test.each([
    { steps: ['a', 'b', 'c', 'd'], message: 'write a smaller v1 definition' },
    { steps: ['s'.repeat(121)], message: '120 characters or less' },
    { steps: ['README.md exists', '  '], message: 'A step is empty' },
    {
      steps: ['README.md exists', ' README.md exists'],
      message: 'Two steps have the same text',
    },
  ])('refuses steps: $message', ({ steps, message }) => {
    const result = v1StepTextsSchema.safeParse(steps)
    expect(result.error?.issues[0]?.message).toContain(message)
  })
})

describe('v1LinkSchema', () => {
  test('accepts the address of a CI run', () => {
    const result = v1LinkSchema.safeParse(
      'https://github.com/laststance/gitbox/actions/runs/1',
    )
    expect(result.success).toBe(true)
  })

  test.each([
    { link: 'http://github.com/laststance/gitbox/actions/runs/1' },
    { link: 'javascript:alert(1)' },
    { link: 'https://' },
    { link: '' },
    { link: 'github.com/laststance/gitbox' },
  ])(
    'refuses "$link", which the card would print as an address',
    ({ link }) => {
      const result = v1LinkSchema.safeParse(link)
      expect(result.error?.issues[0]?.message).toBe(
        'The link must be an https:// address',
      )
    },
  )

  test('refuses a link of 2049 characters', () => {
    const result = v1LinkSchema.safeParse(`https://${'a'.repeat(2041)}`)
    expect(result.error?.issues[0]?.message).toBe(
      'The link must be 2048 characters or less',
    )
  })
})

describe('v1DraftSchema', () => {
  test('takes a plan with steps and no proof link, trimmed', () => {
    // Act
    const result = v1DraftSchema.safeParse({
      definition: ' A user can sign in. ',
      steps: [' README.md exists '],
      proofUrl: null,
    })

    // Assert
    expect(result.data).toEqual({
      definition: 'A user can sign in.',
      steps: ['README.md exists'],
      proofUrl: null,
    })
  })

  test('takes a plan without steps that links the CI run', () => {
    const result = v1DraftSchema.safeParse({
      definition: 'A user can sign in.',
      steps: [],
      proofUrl: 'https://github.com/laststance/gitbox/actions/runs/1',
    })
    expect(result.success).toBe(true)
  })

  test.each([
    {
      plan: 'no step left and no proof link',
      draft: {
        definition: 'A user can sign in.',
        steps: [],
        proofUrl: null,
      },
      field: 'proofUrl',
      message:
        'Without a step left, add the link to the CI run that shows it works',
    },
    {
      plan: 'two steps with the same text',
      draft: {
        definition: 'A user can sign in.',
        steps: ['README.md exists', 'README.md exists '],
        proofUrl: null,
      },
      field: 'steps',
      message: 'Two steps have the same text',
    },
    {
      plan: 'a proof link that is not https',
      draft: {
        definition: 'A user can sign in.',
        steps: [],
        proofUrl: 'http://github.com/laststance/gitbox/actions/runs/1',
      },
      field: 'proofUrl',
      message: 'The link must be an https:// address',
    },
  ])('refuses $plan, under $field', ({ draft, field, message }) => {
    // Act
    const result = v1DraftSchema.safeParse(draft)

    // Assert
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ path: [field], message }),
    ])
  })

  test('names the missing proof link together with an empty definition', () => {
    // Arrange: the dialog shows every message at once
    const result = v1DraftSchema.safeParse({
      definition: '',
      steps: [],
      proofUrl: null,
    })

    // Assert
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ['definition'],
      ['proofUrl'],
    ])
  })
})

describe('text PostgreSQL cannot store', () => {
  test.each([
    {
      field: 'the v1 definition',
      isAccepted: (text: string) => v1DefinitionSchema.safeParse(text).success,
    },
    {
      field: 'a v1 step',
      isAccepted: (text: string) => v1StepTextsSchema.safeParse([text]).success,
    },
    {
      field: 'a link of a v1 plan',
      isAccepted: (text: string) =>
        v1LinkSchema.safeParse(`https://example.com/${text}`).success,
    },
    {
      field: 'the address of a project link',
      isAccepted: (text: string) =>
        projectLinkUrlSchema.safeParse(`https://example.com/${text}`).success,
    },
    {
      field: 'the type of a project link',
      isAccepted: (text: string) =>
        projectLinkSchema.safeParse({ type: text, url: 'https://example.com' })
          .success,
    },
    {
      field: 'a comment',
      isAccepted: (text: string) => commentSchema.safeParse(text).success,
    },
  ])('is refused in $field, and an emoji is not', ({ isAccepted }) => {
    expect(isAccepted('a\u0000b')).toBe(false)
    expect(isAccepted('half \ud83d')).toBe(false)
    expect(isAccepted('whole\u{1F600}')).toBe(true)
  })
})
