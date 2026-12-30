/**
 * Unit Tests: what the proxy lets a signed-out visitor open
 *
 * The PWA manifest and the link-preview images are fetched without a
 * session, and an address of link sharing (removed) goes to the login page
 * like every other page. The E2E specs cannot catch a regression here: test mode
 * skips the sign-in check in the proxy, so they pass even when production
 * sends every visitor to the login page. This file runs the real sign-in
 * check with a Supabase client that reports no session.
 *
 * @see src/proxy.ts
 */

import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { proxy } from '@/proxy'

// The sign-in check only runs outside E2E test mode.
vi.mock('@/tests/isTestMode', () => ({
  isTestMode: (): boolean => false,
}))

// A Supabase client for a browser that carries no session cookie.
vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getClaims: vi.fn(async () => ({ data: null, error: null })),
    },
  })),
}))

vi.mock('@/lib/security-events', () => ({
  logSecurityEvent: vi.fn(),
}))

describe('proxy() for a signed-out visitor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // Value: protects=an address of link sharing (removed) needs an account
  //   like every other page; fails_when=a pass-through for /public/ comes
  //   back in the proxy; why_new=E2E test mode bypasses the sign-in check,
  //   so no other test runs it for this path; seam=none; no_claim=what a
  //   signed-in visitor sees there (the root 404)
  test('sends the visitor of an address from the removed link sharing to login', async () => {
    // Arrange
    const oldSharingRequest = new NextRequest(
      'https://gitbox.example/public/a1b2c3d4e5f6',
    )

    // Act
    const response = await proxy(oldSharingRequest)

    // Assert
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'https://gitbox.example/login?next=%2Fpublic%2Fa1b2c3d4e5f6',
    )
  })

  // Value: protects=a link opened without a session ends on its page after the
  //   sign-in, with the card or the repository it names; fails_when=the login
  //   address loses the page or its query; why_new=E2E test mode bypasses the
  //   sign-in check; seam=none; no_claim=the rest of the way, see
  //   sign-in-redirect.test.ts
  test.each([
    [
      'a board',
      '/board/00000000-0000-0000-0000-000000000100',
      '/login?next=%2Fboard%2F00000000-0000-0000-0000-000000000100',
    ],
    [
      'a card on a board',
      '/board/00000000-0000-0000-0000-000000000100?card=00000000-0000-4000-8000-000000000001',
      '/login?next=%2Fboard%2F00000000-0000-0000-0000-000000000100%3Fcard%3D00000000-0000-4000-8000-000000000001',
    ],
    [
      'a repository on Project Cockpit',
      '/cockpit?repo=laststance%2Fgitbox',
      '/login?next=%2Fcockpit%3Frepo%3Dlaststance%252Fgitbox',
    ],
    ['Repository Inbox', '/inbox', '/login?next=%2Finbox'],
    [
      'a repository on Vigil',
      '/vigil?repo=laststance%2Fgitbox',
      '/login?next=%2Fvigil%3Frepo%3Dlaststance%252Fgitbox',
    ],
    ['Settings', '/settings', '/login?next=%2Fsettings'],
  ])(
    'remembers a link to %s on the way to the login page',
    async (_page, link, loginAddress) => {
      // Arrange
      const linkRequest = new NextRequest(`https://gitbox.example${link}`)

      // Act
      const response = await proxy(linkRequest)

      // Assert
      expect(response.status).toBe(307)
      expect(response.headers.get('location')).toBe(
        `https://gitbox.example${loginAddress}`,
      )
    },
  )

  test('keeps the login address short for the boards, where a sign-in ends anyway', async () => {
    // Arrange
    const boardsRequest = new NextRequest('https://gitbox.example/boards')

    // Act
    const response = await proxy(boardsRequest)

    // Assert
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'https://gitbox.example/login',
    )
  })

  test('remembers no page for a refused Server Action', async () => {
    // Arrange
    const actionRequest = new NextRequest('https://gitbox.example/settings', {
      method: 'POST',
      body: '[]',
    })

    // Act
    const response = await proxy(actionRequest)

    // Assert
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'https://gitbox.example/login',
    )
  })

  // Value: protects=the MCP Server guide is readable without an account;
  //   fails_when=/docs/mcp leaves publicPaths in the proxy; why_new=E2E test
  //   mode bypasses the sign-in check, so the E2E spec of the page passes even
  //   when production sends every reader to login; seam=none; no_claim=what
  //   the page says
  test('opens the MCP Server guide without sending the reader to login', async () => {
    // Arrange
    const guideRequest = new NextRequest('https://gitbox.example/docs/mcp')

    // Act
    const response = await proxy(guideRequest)

    // Assert
    expect(response.status).toBe(200)
    expect(response.headers.get('location')).toBeNull()
  })

  // Value: protects=an agent without a token finds out where to sign in;
  //   fails_when=the metadata path leaves publicPaths; why_new=E2E test mode
  //   bypasses the sign-in check; seam=none; no_claim=what the route answers
  test('lets an agent read where to sign in for the MCP server', async () => {
    // Arrange
    const metadataRequest = new NextRequest(
      'https://gitbox.example/.well-known/oauth-protected-resource/api/mcp',
    )

    // Act
    const response = await proxy(metadataRequest)

    // Assert
    expect(response.status).toBe(200)
    expect(response.headers.get('location')).toBeNull()
  })

  // Value: protects=a visitor who has to sign in first comes back to the
  //   request of their agent; fails_when=the login address loses the page or
  //   the id; why_new=the proxy kept no address before; seam=none;
  //   no_claim=the rest of the way, see sign-in-redirect.test.ts
  test('remembers the request of an agent on the way to the login page', async () => {
    // Arrange
    const consentRequest = new NextRequest(
      'https://gitbox.example/oauth/consent?authorization_id=abc123',
    )

    // Act
    const response = await proxy(consentRequest)

    // Assert
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'https://gitbox.example/login?next=%2Foauth%2Fconsent%3Fauthorization_id%3Dabc123',
    )
  })

  test('drops the silent-refresh count on the login page the cap redirects to', async () => {
    // Arrange
    const loginRequest = new NextRequest(
      'https://gitbox.example/login?error=token_refresh_failed',
    )

    // Act
    const response = await proxy(loginRequest)

    // Assert
    expect(response.status).toBe(200)
    expect(response.headers.get('set-cookie')).toContain('gh_refresh_count=')
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
  })

  test('leaves the silent-refresh count on a login page with a different error', async () => {
    // Arrange
    const loginRequest = new NextRequest(
      'https://gitbox.example/login?error=auth_failed',
    )

    // Act
    const response = await proxy(loginRequest)

    // Assert
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  test('does not forward a path below the Sentry tunnel route to Sentry', async () => {
    // Arrange
    const belowTunnelRequest = new NextRequest(
      'https://gitbox.example/monitoring/anything',
      { method: 'POST', body: '{}' },
    )

    // Act
    const response = await proxy(belowTunnelRequest)

    // Assert
    expect(response.headers.get('x-middleware-rewrite')).toBeNull()
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'https://gitbox.example/login',
    )
  })

  test('lets a browser finish signing in after it sent more error reports than the tunnel forwards', async () => {
    // Arrange: one address is over its error report limit (the 121st report
    // of the minute is refused). 203.0.113.0/24 is reserved for documentation.
    let lastReportResponse = new Response()
    for (let reportNumber = 1; reportNumber <= 121; reportNumber++) {
      lastReportResponse = await proxy(
        new NextRequest('https://gitbox.example/monitoring', {
          method: 'POST',
          body: '{}',
          headers: { 'x-forwarded-for': '203.0.113.20' },
        }),
      )
    }
    expect(lastReportResponse.status).toBe(429)

    // Act: the OAuth callback of the same address, limited to 10 a minute
    const callbackResponse = await proxy(
      new NextRequest('https://gitbox.example/auth/callback', {
        headers: { 'x-forwarded-for': '203.0.113.20' },
      }),
    )

    // Assert: error reports did not use up the sign-in limit
    expect(callbackResponse.status).toBe(200)
    expect(callbackResponse.headers.get('location')).toBeNull()
  })

  // Value: protects=the callback's own sentence and a separate bucket from the tunnel
  //   fails_when=the 11th callback is not 429, or the body differs
  //   no_claim=production has published the firewall rule (this file uses the in-process counter)
  test('refuses the 11th sign-in callback from one address in a minute', async () => {
    // Arrange
    const callbackRequest = (): NextRequest =>
      new NextRequest('https://gitbox.example/auth/callback', {
        headers: { 'x-forwarded-for': '203.0.113.21' },
      })
    const allowedResponses: Response[] = []
    for (let attempt = 1; attempt <= 10; attempt++) {
      allowedResponses.push(await proxy(callbackRequest()))
    }

    // Act
    const refusedResponse = await proxy(callbackRequest())

    // Assert
    expect(allowedResponses.every((response) => response.status !== 429)).toBe(
      true,
    )
    expect(refusedResponse.status).toBe(429)
    expect(await refusedResponse.text()).toBe(
      'Too many authentication attempts. Please try again later.',
    )
    expect(refusedResponse.headers.get('retry-after')).toBe('60')
  })

  // The browser fetches the manifest for the install prompt and crawlers fetch
  // the images for link previews. None of them carries a session cookie.
  const sessionlessMetadataPaths = [
    '/manifest.json',
    '/manifest.webmanifest',
    '/opengraph-image',
    '/twitter-image',
    '/apple-icon',
  ]

  for (const metadataPath of sessionlessMetadataPaths) {
    test(`serves ${metadataPath} without sending the request to login`, async () => {
      // Arrange
      const metadataRequest = new NextRequest(
        `https://gitbox.example${metadataPath}`,
      )

      // Act
      const response = await proxy(metadataRequest)

      // Assert
      expect(response.status).toBe(200)
      expect(response.headers.get('location')).toBeNull()
    })
  }
})
