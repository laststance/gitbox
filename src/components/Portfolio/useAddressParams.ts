/**
 * useAddressParams Hook
 *
 * The search parameters of a page as its state: a reload and a shared link
 * show the same view, search and open repository.
 */

import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useMockPage } from '@/components/Onboarding/mock-page-context'

/**
 * How long after the last key a search is written to the address. Safari
 * refuses more than 100 writes in 10 seconds, and each one draws the page.
 */
const TYPING_PAUSE_MS = 300

interface ShownParams {
  /** The search parameters the page shows, as a query string. */
  query: string
  /** How long the address may wait for them. */
  writeDelayMs: number
}

/**
 * Changes parameters. An empty value removes one.
 *
 * @param fields - The parameters to change; the others stay.
 * @param options - `isTyping` waits for a pause before the address is written.
 */
export type ChangeAddressParams = (
  fields: Record<string, string>,
  options?: { isTyping?: boolean },
) => void

/**
 * Holds the search parameters of the page and writes them to the address.
 *
 * The state is the page's own, not the router's: a field that is typed into
 * must show a key at once, and the router answers later. An address this hook
 * did not write (Back, a link to the same page) is taken over.
 *
 * The entry in the history is replaced, so Back leaves the page.
 * Called by {@link RepositoryInbox}, {@link FocusBoard},
 * {@link ProjectCockpit} and {@link VigilPage}.
 *
 * @returns The parameters, and the function that changes them.
 * @example
 * const [params, changeParams] = useAddressParams()
 * params.get('view')                    // => 'sleeping'
 * changeParams({ view: 'all', q: '' })  // ?view=all
 */
export function useAddressParams(): [URLSearchParams, ChangeAddressParams] {
  // The mock page of an onboarding starts as a first visit does, and leaves
  // the address of the user as it is
  const isMockPage = useMockPage() !== null
  const currentAddress = useSearchParams().toString()
  const address = isMockPage ? '' : currentAddress
  const [shown, setShown] = useState<ShownParams>({
    query: address,
    writeDelayMs: 0,
  })
  const [seenAddress, setSeenAddress] = useState(address)
  // The last address this hook wrote, until another one is taken over
  const [writtenAddress, setWrittenAddress] = useState<string | null>(null)

  if (address !== seenAddress) {
    setSeenAddress(address)
    // What this hook wrote comes back late, when the user may have typed on
    if (address !== writtenAddress) {
      setShown({ query: address, writeDelayMs: 0 })
      setWrittenAddress(null)
    }
  }

  useEffect(() => {
    if (isMockPage) return
    const { query, writeDelayMs } = shown
    const writeAddress = (): void => {
      const url = new URL(window.location.href)
      if (url.searchParams.toString() === query) return
      url.search = query
      setWrittenAddress(query)
      window.history.replaceState(null, '', url)
    }
    // Not even a timer of 0 ms for a choice: a reload right after a press
    // would load the address from before it
    if (writeDelayMs === 0) {
      writeAddress()
      return
    }
    const timer = setTimeout(writeAddress, writeDelayMs)
    return (): void => clearTimeout(timer)
  }, [shown, isMockPage])

  const changeParams = useCallback<ChangeAddressParams>(
    (fields, { isTyping = false } = {}) =>
      setShown(({ query }) => {
        const params = new URLSearchParams(query)
        for (const [name, value] of Object.entries(fields)) {
          if (value) params.set(name, value)
          else params.delete(name)
        }
        return {
          query: params.toString(),
          writeDelayMs: isTyping ? TYPING_PAUSE_MS : 0,
        }
      }),
    [],
  )

  const params = useMemo(() => new URLSearchParams(shown.query), [shown.query])
  return [params, changeParams]
}
