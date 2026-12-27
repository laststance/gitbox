/**
 * Themed Toaster
 *
 * The app's toasts, drawn in the light or the dark palette of the toast
 * library to match the theme the user chose.
 */

'use client'

import { memo } from 'react'
import { Toaster, type ToasterProps } from 'sonner'

import { type ThemeType, isDarkTheme } from '@/lib/constants/themes'
import { TOASTER_ID } from '@/lib/constants/toast'
import { selectTheme } from '@/lib/redux/slices/settingsSlice'
import { useAppSelector } from '@/lib/redux/store'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'

/**
 * Renders every toast of the app. Exists because the toast library knows
 * light, dark and system only, and stayed light in the seven dark themes.
 * Rendered once by the root layout, inside {@link ReduxProvider}.
 *
 * `pointer-events-auto`: a modal dialog of Radix takes presses from the whole
 * page, and a toast above it could be read and not pressed. Every toast
 * inherits it; the place around the toasts belongs to nobody, dialog or not.
 *
 * @returns The toaster, bottom right, with rich colors.
 * @example
 * <ReduxProvider>
 *   {children}
 *   <ThemedToaster />
 * </ReduxProvider>
 */
export const ThemedToaster = memo(function ThemedToaster() {
  const theme = useAppSelector(selectTheme)

  return (
    <div id={TOASTER_ID} className="pointer-events-auto">
      <Toaster
        richColors
        position="bottom-right"
        theme={toToastScheme(theme)}
      />
    </div>
  )
}, areServerRenderedPropsEqual)

/**
 * Maps one of the app's themes to the palette the toast library draws in.
 *
 * @param theme - The theme chosen in the sidebar.
 * @returns
 * - `'system'` for the System theme: the library follows the device, as the page does
 * - `'dark'` for a dark theme (dark, midnight, graphite, forest, ocean, plum, rust)
 * - `'light'` for a light theme
 * @example
 * toToastScheme('midnight') // => 'dark'
 * toToastScheme('rose')     // => 'light'
 * toToastScheme('system')   // => 'system'
 */
function toToastScheme(theme: ThemeType): NonNullable<ToasterProps['theme']> {
  if (theme === 'system') return 'system'
  return isDarkTheme(theme) ? 'dark' : 'light'
}
