/**
 * Themed Toaster
 *
 * The app's toasts, drawn in the light or the dark palette of the toast
 * library to match the theme the user chose.
 */

'use client'

import { memo, useEffect, useRef, type MouseEvent } from 'react'
import { Toaster, type ToasterProps } from 'sonner'

import { type ThemeType, isDarkTheme } from '@/lib/constants/themes'
import { TOASTER_ID } from '@/lib/constants/toast'
import { selectTheme } from '@/lib/redux/slices/settingsSlice'
import { useAppSelector } from '@/lib/redux/store'
import { areServerRenderedPropsEqual } from '@/lib/utils/are-server-rendered-props-equal'
import { isHTMLElement } from '@/lib/utils/dom'

/**
 * Renders every toast of the app. Exists because the toast library knows
 * light, dark and system only, and stayed light in the seven dark themes.
 * Rendered once by the root layout, inside {@link ReduxProvider}.
 *
 * `pointer-events-auto`: a modal dialog of Radix takes presses from the whole
 * page, and a toast above it could be read and not pressed. Every toast
 * inherits it; the place around the toasts belongs to nobody, dialog or not.
 *
 * The keyboard focus stays with the user's work. Sonner remembers where the
 * focus was when it came to a toast, and gives it back when the toasts lose
 * it or the last one leaves, whatever the user does by then: after "Undo" the
 * focus left a field in which the user was typing eight seconds later. So a
 * press with the mouse or a finger does not move the focus to a toast at all,
 * and one that came with the keyboard leaves before its toast does.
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
  const toasterRef = useRef<HTMLDivElement>(null)

  // A press elsewhere while the focus is on a toast: Sonner gives the focus
  // back first, and the browser moves it to what was pressed afterwards. The
  // other way round the browser would drop its own move
  useEffect(() => {
    const leaveOnPressElsewhere = ({ target }: PointerEvent): void => {
      const isOnToaster =
        target instanceof Node && toasterRef.current?.contains(target)
      if (!isOnToaster) giveFocusBack(toasterRef.current)
    }
    document.addEventListener('pointerdown', leaveOnPressElsewhere, true)
    return (): void =>
      document.removeEventListener('pointerdown', leaveOnPressElsewhere, true)
  }, [])

  return (
    <div
      ref={toasterRef}
      id={TOASTER_ID}
      className="pointer-events-auto"
      onMouseDown={keepFocusWhereItIs}
      // After the handler of the button, whose toast leaves now
      onClick={(event) => giveFocusBack(event.currentTarget)}
    >
      <Toaster
        richColors
        position="bottom-right"
        theme={toToastScheme(theme)}
      />
    </div>
  )
}, areServerRenderedPropsEqual)

/** A press moves the focus to what it lands on, unless its default is off. */
const keepFocusWhereItIs = (event: MouseEvent): void => event.preventDefault()

/**
 * Takes the keyboard focus off the toasts, if it is on one. Sonner answers by
 * giving it back to where it came from, and forgets that place.
 *
 * @param toaster - The element all toasts are in.
 */
function giveFocusBack(toaster: HTMLElement | null): void {
  const { activeElement } = document
  if (isHTMLElement(activeElement) && toaster?.contains(activeElement)) {
    activeElement.blur()
  }
}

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
