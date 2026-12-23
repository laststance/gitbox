import { describe, expect, test } from 'vitest'

import { isAgentSession } from '@/lib/auth/is-agent-session'

describe('isAgentSession', () => {
  // Value: protects=the web app and the tables agree on whose token it is;
  //   fails_when=an agent's token counts as a browser session, or the other
  //   way round; why_new=the readers of a session are tested with a full
  //   client_id only; seam=none; no_claim=the policies themselves, see
  //   agent-token-data-access.spec.ts
  test.each([
    ['the id of an agent', { client_id: '8ffec7f0-3d75-4153-b24a' }, true],
    ['an empty client_id, as the policies see it', { client_id: '' }, true],
    ['no client_id', { sub: 'user-1' }, false],
    ['a client_id of null', { client_id: null }, false],
  ])('tells a token with %s', (_what, claims, isAgent) => {
    expect(isAgentSession(claims)).toBe(isAgent)
  })
})
