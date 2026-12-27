/**
 * ThemeToggle Component
 *
 * A dropdown menu for selecting the application theme.
 * Displays Sun/Moon icon based on current theme type.
 * Groups themes into: System, Light Themes, Dark Themes.
 *
 * Used in Sidebar for global theme access.
 * Supports collapsed sidebar mode with icon-only display.
 */

'use client'

import { Sun, Moon, Monitor, Check, Palette } from 'lucide-react'
import { memo, useMemo } from 'react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useTheme } from '@/hooks/use-theme'
import {
  type ThemeType,
  LIGHT_THEME_IDS,
  DARK_THEME_IDS,
  THEME_INFO,
  isDarkTheme,
} from '@/lib/constants/themes'
import { cn } from '@/lib/utils'

interface ThemeToggleProps {
  /** Whether the sidebar is collapsed (icon-only mode) */
  isCollapsed?: boolean
  /**
   * Side of the button the list of themes opens on. `right` beside a sidebar
   * that stands next to the page; `bottom` inside a sidebar that lies over
   * the page on a phone, where the list would leave the screen on the right.
   */
  menuSide?: 'right' | 'bottom'
}

/**
 * ThemeToggle Component
 *
 * A compact dropdown for theme selection, designed for sidebar use.
 * Shows current theme indicator (Sun/Moon) and provides full theme selection.
 * Supports collapsed mode with icon-only button and tooltip.
 *
 * @param isCollapsed - When true, displays icon-only with tooltip
 * @param menuSide - Side of the button the list opens on (default `right`)
 * @example
 * <ThemeToggle isCollapsed={false} menuSide="bottom" />
 */
export const ThemeToggle = memo(function ThemeToggle({
  isCollapsed = false,
  menuSide = 'right',
}: ThemeToggleProps) {
  const { theme, setTheme, mounted } = useTheme()

  /**
   * Determines the icon to display based on current theme.
   * - system: Monitor icon
   * - dark themes: Moon icon
   * - light themes: Sun icon
   */
  const ThemeIcon = useMemo(() => {
    if (theme === 'system') return Monitor
    if (isDarkTheme(theme)) return Moon
    return Sun
  }, [theme])

  /**
   * Get display name for current theme.
   */
  const currentThemeName = useMemo(() => {
    return THEME_INFO[theme]?.name ?? 'Theme'
  }, [theme])

  // Prevent hydration mismatch
  if (!mounted) {
    return (
      <Button
        variant="ghost"
        size={isCollapsed ? 'icon' : 'sm'}
        className={cn(
          'text-muted-foreground',
          isCollapsed ? 'h-8 w-full' : 'w-full justify-start gap-2',
        )}
        disabled
      >
        <Palette className="h-4 w-4" />
        {!isCollapsed && <span>Theme</span>}
      </Button>
    )
  }

  // Trigger button - different styles based on collapsed state
  const triggerButton = (
    <Button
      variant="ghost"
      size={isCollapsed ? 'icon' : 'sm'}
      className={cn(
        'text-muted-foreground hover:text-foreground',
        isCollapsed ? 'h-8 w-full' : 'w-full justify-start gap-2',
      )}
      // The rail shows the icon alone: the name the labels gave is kept
      aria-label={isCollapsed ? `Theme: ${currentThemeName}` : undefined}
    >
      <ThemeIcon className="h-4 w-4" />
      {!isCollapsed && (
        <>
          <span className="flex-1 text-left">Theme</span>
          {/* No color of its own: the name has the button's, muted at rest
              and the foreground color on the hover fill. Muted on that fill
              it was between 1.9:1 and 2.4:1 in six dark themes, and dimmed
              to 70% between 2.6:1 and 4.0:1 on the sidebar in every theme */}
          <span className="text-xs">{currentThemeName}</span>
        </>
      )}
    </Button>
  )

  // Dropdown menu content (shared between both modes)
  const menuContent = (
    <DropdownMenuContent
      side={menuSide}
      align="start"
      className="w-56"
      sideOffset={8}
    >
      {/* System Theme */}
      <DropdownMenuLabel className="flex items-center gap-2">
        <Monitor className="h-4 w-4" />
        System
      </DropdownMenuLabel>
      <ThemeMenuItem
        themeId="system"
        currentTheme={theme}
        onSelect={() => setTheme('system')}
      />

      <DropdownMenuSeparator />

      {/* Light Themes */}
      <DropdownMenuLabel className="flex items-center gap-2">
        <Sun className="h-4 w-4" />
        Light
      </DropdownMenuLabel>
      {LIGHT_THEME_IDS.map((themeId) => (
        <ThemeMenuItem
          key={themeId}
          themeId={themeId}
          currentTheme={theme}
          onSelect={() => setTheme(themeId)}
        />
      ))}

      <DropdownMenuSeparator />

      {/* Dark Themes */}
      <DropdownMenuLabel className="flex items-center gap-2">
        <Moon className="h-4 w-4" />
        Dark
      </DropdownMenuLabel>
      {DARK_THEME_IDS.map((themeId) => (
        <ThemeMenuItem
          key={themeId}
          themeId={themeId}
          currentTheme={theme}
          onSelect={() => setTheme(themeId)}
        />
      ))}
    </DropdownMenuContent>
  )

  // Collapsed mode: wrap trigger with tooltip
  if (isCollapsed) {
    return (
      <DropdownMenu>
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>{triggerButton}</DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">
            Theme: {currentThemeName}
          </TooltipContent>
        </Tooltip>
        {menuContent}
      </DropdownMenu>
    )
  }

  // Expanded mode: standard dropdown
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{triggerButton}</DropdownMenuTrigger>
      {menuContent}
    </DropdownMenu>
  )
})

/**
 * Individual theme menu item with color indicator and check mark.
 */
interface ThemeMenuItemProps {
  themeId: ThemeType
  currentTheme: ThemeType
  onSelect: () => void
}

const ThemeMenuItem = memo(function ThemeMenuItem({
  themeId,
  currentTheme,
  onSelect,
}: ThemeMenuItemProps) {
  const info = THEME_INFO[themeId]
  const isSelected = currentTheme === themeId

  return (
    <DropdownMenuItem
      onClick={onSelect}
      className="flex cursor-pointer items-center gap-2"
    >
      {/* Color swatch */}
      {themeId === 'system' ? (
        <div className="bg-muted flex h-4 w-4 items-center justify-center rounded-full">
          <Monitor className="text-muted-foreground h-2.5 w-2.5" />
        </div>
      ) : (
        <div
          // A line of the text color: the color of a theme can be the color
          // of the menu, as Dark in the theme Dark and Default in Default
          className="border-foreground/30 h-4 w-4 rounded-full border shadow-sm"
          style={{ backgroundColor: info?.color }}
        />
      )}
      {/* Theme name */}
      <span className="flex-1">{info?.name}</span>
      {/* Check mark for selected theme. No color of its own: it has the
          item's, also on the accent fill of the item under the pointer or
          the keyboard, where the theme color was between 1.3:1 and 1.8:1 in
          six dark themes */}
      {isSelected && <Check className="h-4 w-4" />}
    </DropdownMenuItem>
  )
})
