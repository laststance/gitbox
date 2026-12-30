/**
 * Unit Tests: the link types a user made
 *
 * @see src/lib/actions/user-presets.ts
 */

import { expect, test, vi } from 'vitest'

import { getUserPresets } from '@/lib/actions/user-presets'
import { getCachedClaims } from '@/lib/auth/get-cached-claims'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

vi.mock('@/lib/auth/get-cached-claims', () => ({ getCachedClaims: vi.fn() }))

test('leaves out a type that became a built-in one, so the list of link types names Website once', async () => {
  // Arrange: the owner made a type WebSite before Website was built in
  const query = {
    select: () => query,
    eq: () => query,
    order: async () => ({
      data: [
        { id: 'preset-1', value: 'unsplash', label: 'Unsplash', icon: 'Image' },
        { id: 'preset-2', value: 'website', label: 'WebSite', icon: 'Link' },
      ],
      error: null,
    }),
  }
  vi.mocked(getCachedClaims).mockResolvedValue({
    supabase: { from: () => query },
    claims: { sub: 'user-1' },
  } as unknown as Awaited<ReturnType<typeof getCachedClaims>>)

  // Act
  const result = await getUserPresets()

  // Assert
  expect(result).toEqual({
    success: true,
    data: [
      { id: 'preset-1', value: 'unsplash', label: 'Unsplash', icon: 'Image' },
    ],
  })
})
