/**
 * Client fetch for one board's columns and cards.
 *
 * Server Actions share one queue, so a read sent while a write has no answer
 * waits behind that write. This GET does not. {@link useBoardServerSync} calls
 * it after such a write, and again when Try again follows a read that is still
 * waiting: that read is still in the queue. Every other refetch calls
 * {@link getBoardBundle}, which stays in the queue and so runs after the
 * writes already sent.
 */

import { destr } from 'destr'

import type { BoardBundle } from '@/lib/actions/mappers'
import { SERVER_ANSWER_TIME_LIMIT_MS } from '@/lib/constants/requests'

/**
 * Path of the board bundle route.
 *
 * @param boardId - Board to read.
 * @returns The path {@link fetchBoardBundle} requests.
 * @example
 * boardBundlePath('board-1') // => '/api/boards/board-1'
 */
export function boardBundlePath(boardId: string): string {
  return `/api/boards/${encodeURIComponent(boardId)}`
}

/**
 * Loads one board's columns and cards without waiting behind a Server Action.
 *
 * A network failure or a body that is not this route's JSON throws, and
 * {@link useBoardServerSync} offers a retry. `null` means the board cannot be
 * shown (it is gone, or there is no session).
 *
 * @param boardId - Board to read.
 * @returns The bundle, or `null` when the route answers 404.
 * @throws When the response is not this route's JSON, the request fails on the
 * way, or it gets no answer within {@link SERVER_ANSWER_TIME_LIMIT_MS}.
 * @example
 * const bundle = await fetchBoardBundle('board-1')
 * bundle?.repoCards
 */
export async function fetchBoardBundle(
  boardId: string,
): Promise<BoardBundle | null> {
  const response = await fetch(boardBundlePath(boardId), {
    headers: { accept: 'application/json' },
    // A hung read must reject. The page stops waiting at the same limit and
    // may send the next fetch before this rejection arrives.
    signal: AbortSignal.timeout(SERVER_ANSWER_TIME_LIMIT_MS),
  })
  // 404 still carries `{ bundle: null }`. A 500 does not, and throws.
  const hasBundle = response.status === 200 || response.status === 404
  const body = hasBundle ? destr<unknown>(await response.text()) : undefined
  if (!isBoardBundleResponse(body)) {
    throw new Error(`Board request failed with status ${response.status}`)
  }
  return body.bundle
}

/**
 * Tells this route's JSON from an empty or HTML error page.
 *
 * @param value - Whatever the response body was.
 * @returns Whether it is `{ bundle }` with a bundle or `null`.
 */
function isBoardBundleResponse(
  value: unknown,
): value is { bundle: BoardBundle | null } {
  if (typeof value !== 'object' || value === null || !('bundle' in value)) {
    return false
  }
  const bundle = value.bundle
  if (bundle === null) return true
  return (
    typeof bundle === 'object' &&
    'statusLists' in bundle &&
    'repoCards' in bundle &&
    Array.isArray(bundle.statusLists) &&
    Array.isArray(bundle.repoCards)
  )
}
