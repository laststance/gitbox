'use client'

import { useEffect } from 'react'

import { useStorageHydrated } from '@/hooks/use-storage-hydrated'
import { selectCompactMode } from '@/lib/redux/slices/settingsSlice'
import { useAppSelector } from '@/lib/redux/store'

/**
 * Puts the setting Compact Mode on the page, as `data-density="compact"` on
 * `<html>`. The `compact:` classes read it (globals.css).
 *
 * Called by {@link ThemeApplicator}, so it follows the switch at once. The
 * script in the root layout sets the same attribute before the first paint;
 * until the stored settings are back this hook leaves it as it is.
 *
 * @example
 * useCompactMode()
 */
export function useCompactMode(): void {
  const hasHydrated = useStorageHydrated()
  const isCompact = useAppSelector(selectCompactMode)

  useEffect(() => {
    if (!hasHydrated) return
    if (isCompact) {
      document.documentElement.setAttribute('data-density', 'compact')
    } else {
      document.documentElement.removeAttribute('data-density')
    }
  }, [hasHydrated, isCompact])
}
