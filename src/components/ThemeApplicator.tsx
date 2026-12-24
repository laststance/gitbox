/**
 * Theme Applicator
 *
 * Client component that applies the current theme and Compact Mode to the
 * document. Uses Redux state for both: the theme becomes the data-theme
 * attribute and the dark class, Compact Mode the data-density attribute.
 * Must be placed inside Redux Provider.
 */

'use client'

import { memo } from 'react'

import { useCompactMode } from '@/hooks/use-compact-mode'
import { useTheme } from '@/hooks/use-theme'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

/**
 * Renders nothing but applies theme to document via useTheme hook.
 * The useTheme hook's useEffect handles applying data-theme and dark class.
 */
export const ThemeApplicator = memo(function ThemeApplicator() {
  // Call useTheme to trigger theme application effects
  useTheme()
  useCompactMode()

  // This component renders nothing - it just triggers the theme effects
  return null
}, areServerRenderedPropsEqual)
