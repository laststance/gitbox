/**
 * Unit Tests: the token of an AI agent as the session cookie
 *
 * An agent that a user approved holds a valid token of that user. It is meant
 * for `/api/mcp`. This file runs the proxy's real sign-in check with a client
 * that reports the claims of such a token. The E2E specs cannot: test mode
 * skips the check.
 *
 * @see src/proxy.ts
 */

import { NextRequest } from 'next/server'
import { describe, expect, test, vi } from 'vitest'

import { proxy } from '@/proxy'

const { sessionClaims } = vi.hoisted(() => {
  const sessionClaims: { current: Record<string, unknown> } = { current: {} }
  return { sessionClaims }
})

// The sign-in check only runs outside E2E test mode.
vi.mock('@/tests/isTestMode', () => ({
  isTestMode: (): boolean => false,
}))

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getClaims: vi.fn(async () => ({
        data: {
          claims: {
            sub: '00000000-0000-0000-0000-000000000001',
            exp: Math.floor(Date.now() / 1000) + 3600,
            ...sessionClaims.current,
          },
        },
        error: null,
      })),
    },
  })),
}))

vi.mock('@/lib/security-events', () => ({
  logSecurityEvent: vi.fn(),
}))

describe('proxy() for the token of an AI agent', () => {
  // Value: protects=an agent's token as the cookie opens no page;
  //   fails_when=the proxy accepts claims with a client_id; why_new=no such
  //   token existed before; seam=none; no_claim=none beyond protects
  test('sends it to login on /boards', async () => {
    // Arrange
    sessionClaims.current = {
      client_id: '8ffec7f0-3d75-4153-b24a-7ef4d6bca987',
    }

    // Act
    const response = await proxy(
      new NextRequest('https://gitbox.example/boards'),
    )

    // Assert
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'https://gitbox.example/login',
    )
  })

  test('lets the browser session of the same user open /boards', async () => {
    // Arrange
    sessionClaims.current = {}

    // Act
    const response = await proxy(
      new NextRequest('https://gitbox.example/boards'),
    )

    // Assert
    expect(response.status).toBe(200)
    expect(response.headers.get('location')).toBeNull()
  })
})
