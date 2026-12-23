/**
 * Unit Tests: requireUser()
 *
 * The guard of `/account`, which needs the full user of Supabase Auth.
 * `getCachedClaims` runs for real here, so the two agree on what a session is.
 */

import { beforeEach, describe, expect, test, vi } from 'vitest'

import { createClient } from '@/lib/supabase/server'

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}))

// `redirect()` of next/navigation throws, so nothing after it runs
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`)
  },
}))

const USER = { id: '00000000-0000-0000-0000-000000000001' }

/**
 * Give the request a session with these claims. The Auth server knows its
 * user either way: it answers for the token of an agent too.
 */
function signInWithClaims(extraClaims: Record<string, unknown>) {
  const supabase = {
    auth: {
      getClaims: vi.fn(async () => ({
        data: {
          claims: {
            sub: USER.id,
            exp: Math.floor(Date.now() / 1000) + 3600,
            ...extraClaims,
          },
        },
        error: null,
      })),
      getUser: vi.fn(async () => ({ data: { user: USER }, error: null })),
    },
  }
  vi.mocked(createClient).mockResolvedValue(supabase as never)
  return supabase
}

// React.cache() keeps its answer for as long as the module is loaded
async function importFreshGuard() {
  vi.resetModules()
  return import('@/lib/auth/require-user')
}

describe('requireUser()', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('returns the user of a browser session', async () => {
    // Arrange
    const supabase = signInWithClaims({})
    const { requireUser } = await importFreshGuard()

    // Act
    const result = await requireUser()

    // Assert
    expect(result.user).toEqual(USER)
    expect(result.supabase).toBe(supabase)
  })

  // Value: protects=an agent's token as the cookie does not open /account;
  //   fails_when=requireUser asks getUser alone; why_new=no such token existed
  //   before; seam=none; no_claim=none beyond protects
  test('sends the token of an AI agent to the login page', async () => {
    // Arrange
    signInWithClaims({ client_id: '8ffec7f0-3d75-4153-b24a-7ef4d6bca987' })
    const { requireUser } = await importFreshGuard()

    // Act and assert
    await expect(requireUser()).rejects.toThrow('NEXT_REDIRECT:/login')
  })
})
