'use client'

import { memo } from 'react'

import { RouteErrorFallback } from '@/components/RouteErrorFallback'

interface ErrorProps {
  error: Error & { digest?: string }
  retry: () => void
}

/** Shown when GitHub or the database did not answer with the repositories. */
const FocusError = memo(function FocusError({ error, retry }: ErrorProps) {
  return (
    <RouteErrorFallback
      error={error}
      // Next.js also passes `reset`, which draws the same answer again. Only
      // `retry` asks the server
      reset={retry}
      title="Failed to load your repositories"
      description="GitHub or GitBox did not answer. Please try again."
    />
  )
})

export default FocusError
