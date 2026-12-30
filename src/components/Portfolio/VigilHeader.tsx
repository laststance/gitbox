import { memo, type ReactNode } from 'react'

import { PageHeader } from '@/components/Layout/PageHeader'

/**
 * Title of the page `/vigil`, and beside it how much there is to look at. The
 * place is taken from the start, so nothing moves when the numbers arrive, and
 * a screen reader hears each change of them.
 *
 * Not a Client Component: the skeleton of the page renders it too. Rendered by
 * {@link VigilPage} and the `loading.tsx` of the page.
 *
 * @example
 * <VigilHeader status="53 need attention · 171 quiet" />
 */
export const VigilHeader = memo(function VigilHeader({
  status,
}: {
  /** The numbers, or what the page waits for. */
  status: ReactNode
}) {
  return (
    <PageHeader
      title="Vigil"
      description="Which repositories need you, and which only look maintained."
      action={
        <p
          role="status"
          className="text-muted-foreground shrink-0 text-sm tabular-nums"
        >
          {status}
        </p>
      }
    />
  )
})
