/**
 * Unit Tests: fetchDespiteEarlyToken
 *
 * PostgREST can refuse a token that Supabase Auth made in the same second
 * (GITBOX-38). The answers here are real `Response` objects with its body.
 *
 * @see src/lib/supabase/fetch-despite-early-token.ts
 */

import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, expect, test, vi } from 'vitest'

import { fetchDespiteEarlyToken } from '@/lib/supabase/fetch-despite-early-token'
import type { Database } from '@/lib/supabase/types'

const send = vi.fn<typeof fetch>()

beforeEach(() => {
  send.mockReset()
  vi.stubGlobal('fetch', send)
  vi.useFakeTimers()
  return (): void => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

const refuse = (message: string): Response =>
  Response.json(
    { code: 'PGRST303', details: null, hint: null, message },
    { status: 401 },
  )

const makeClient = (): SupabaseClient<Database> =>
  createServerClient<Database>('http://localhost:54321', 'anon', {
    cookies: { getAll: () => [], setAll: () => undefined },
    global: { fetch: fetchDespiteEarlyToken },
  })

// Value: protects=the page after a renewed session has what it asked for, and a write is stored; fails_when=the refusal is handed on, or the second request lacks the method or the body; why_new=GITBOX-38, a read of the settings failed with this answer; seam=the network, the client library is real; no_claim=how long the clock of PostgREST is behind
test('a write that is refused for its new token is sent again after a second', async () => {
  // Arrange
  send
    .mockResolvedValueOnce(refuse('JWT issued at future'))
    .mockResolvedValueOnce(Response.json([{ id: 'board-1' }]))

  // Act
  const answer = makeClient()
    .from('board')
    .update({ name: 'Side projects' })
    .eq('id', 'board-1')
    .select('id')
    .then((result) => result)
  await vi.advanceTimersByTimeAsync(999)
  expect(send).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(1)

  // Assert
  expect(await answer).toMatchObject({ data: [{ id: 'board-1' }], error: null })
  expect(send).toHaveBeenCalledTimes(2)
  expect(send.mock.lastCall?.[1]).toMatchObject({
    method: 'PATCH',
    body: '{"name":"Side projects"}',
  })
})

// Value: protects=a clock that stays wrong reaches Sentry like any other error, and no page waits for ever; fails_when=it is asked again and again, or the error is lost; why_new=as above; seam=as above; no_claim=none beyond protects
test('a second refusal is handed on as it is', async () => {
  send.mockImplementation(async () => refuse('JWT issued at future'))

  const answer = makeClient()
    .from('board')
    .select('id')
    .then((result) => result)
  await vi.advanceTimersByTimeAsync(1000)

  expect((await answer).error).toMatchObject({
    code: 'PGRST303',
    message: 'JWT issued at future',
  })
  expect(send).toHaveBeenCalledTimes(2)
})

// Value: protects=nothing else is slower or sent twice; fails_when=the code alone is asked for, which stands for an expired token too, or any refusal is tried again; why_new=as above; seam=as above; no_claim=none beyond protects
test.each([
  ['an expired token', () => refuse('JWT expired')],
  [
    'a refusal by a rule',
    () => Response.json({ code: '42501' }, { status: 403 }),
  ],
  ['an error of the database', () => new Response('', { status: 500 })],
  ['an answer', () => Response.json([])],
])('%s is handed on at once', async (_name, answer) => {
  send.mockImplementation(async () => answer())

  const response = await fetchDespiteEarlyToken('http://localhost:54321/rest')

  expect(response.status).toBe(answer().status)
  expect(send).toHaveBeenCalledOnce()
})
