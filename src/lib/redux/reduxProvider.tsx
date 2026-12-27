'use client'

/**
 * Redux Provider
 *
 * Client Component wrapper for Redux Provider
 * Next.js App Router requires Provider to be in a Client Component
 */

import { memo, useEffect } from 'react'
import { Provider } from 'react-redux'

import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

import { store, writeWaitingState } from './store'

export const ReduxProvider = memo(function ReduxProvider({
  children,
}: {
  children: React.ReactNode
}) {
  // A page that is hidden can be closed or thrown away without another event
  useEffect(() => {
    const writeWhenHidden = (): void => {
      if (document.visibilityState === 'hidden') writeWaitingState()
    }
    document.addEventListener('visibilitychange', writeWhenHidden)
    window.addEventListener('pagehide', writeWaitingState)
    return (): void => {
      document.removeEventListener('visibilitychange', writeWhenHidden)
      window.removeEventListener('pagehide', writeWaitingState)
    }
  }, [])

  return <Provider store={store}>{children}</Provider>
}, areServerRenderedPropsEqual)
