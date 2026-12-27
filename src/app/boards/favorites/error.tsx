'use client'

import { memo } from 'react'

import { RouteErrorFallback } from '@/components/RouteErrorFallback'

interface ErrorProps {
  error: Error & { digest?: string }
  retry: () => void
}

const FavoritesError = memo(function FavoritesError(props: ErrorProps) {
  return (
    <RouteErrorFallback
      {...props}
      title="Failed to load favorite boards"
      description="Could not load your favorite boards. Please try again."
    />
  )
})

export default FavoritesError
