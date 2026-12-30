'use client'

import type {
  DraggableAttributes,
  DraggableSyntheticListeners,
} from '@dnd-kit/core'
import { ExternalLink } from 'lucide-react'
import Link from 'next/link'
import type React from 'react'
import { memo, type CSSProperties } from 'react'

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { cancelKeyboardDrag } from '@/lib/utils/cancel-keyboard-drag'

import { sidebarRowClass } from './sidebar-row'

/**
 * How a row stands to the page the user is on, as `aria-current` says it:
 * `page` leads to that page, `true` to the page above it.
 */
export type CurrentRow = 'page' | 'true' | undefined

interface RailTooltipProps {
  /** The rail shows the icon alone; the open sidebar needs no tooltip. */
  isRail: boolean
  label: string
  /** Shows no name for the moment, wherever the pointer is. */
  isSilent?: boolean
  children: React.ReactElement
}

/**
 * Names a row of the icon rail under the pointer or the keyboard. Rendered by
 * {@link NavItem} and by the other rows of {@link Sidebar}.
 *
 * @example
 * <RailTooltip isRail label="Search"><button aria-label="Search" /></RailTooltip>
 */
export const RailTooltip = memo(function RailTooltip({
  isRail,
  label,
  isSilent = false,
  children,
}: RailTooltipProps) {
  if (!isRail) return children
  return (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      {!isSilent && <TooltipContent side="right">{label}</TooltipContent>}
    </Tooltip>
  )
})

/** What {@link SidebarPages} hands a row that can be moved. */
export interface NavItemDrag {
  /** What dnd-kit measures and listens on. */
  rowRef: (row: HTMLElement | null) => void
  /** Role and description for a screen reader. */
  attributes: DraggableAttributes
  listeners: DraggableSyntheticListeners
  /** Where the row stands while one is moved. */
  style: CSSProperties
  isDragging: boolean
  /**
   * Another row is moved. This one shows no name meanwhile and is out of reach
   * of the pointer, which would leave the name behind for the time after.
   */
  isOtherDragged: boolean
}

interface NavItemProps {
  href: string
  icon: React.ReactNode
  label: string
  current: CurrentRow
  isRail: boolean
  /** Called when the link is chosen, before the page changes. */
  onNavigate: () => void
  /** For a page without this sidebar: the page the user is on stays open. */
  opensNewTab?: boolean
  /** For a row the user can move. Leave it out for one that stays. */
  drag?: NavItemDrag
}

/**
 * The row while it is moved: a surface of its own above the others. The hover
 * color is named too, because the pointer is on it, and that color is a tint.
 */
const DRAGGED_ROW_CLASS =
  'relative z-10 cursor-grabbing bg-popover text-popover-foreground shadow-md hover:bg-popover hover:text-popover-foreground'

/**
 * A row of the sidebar that leads to a page.
 *
 * Rendered by {@link SidebarPages} for the pages the user can put in order,
 * and by {@link Sidebar} for Settings and MCP Server.
 *
 * @example
 * <NavItem href="/settings" icon={ICON_SETTINGS} label="Settings" current="page" isRail={false} onNavigate={closeOverPage} />
 */
export const NavItem = memo(function NavItem({
  href,
  icon,
  label,
  current,
  isRail,
  onNavigate,
  opensNewTab = false,
  drag,
}: NavItemProps) {
  // The rail shows the icon alone: the name the label gave is kept. A new
  // tab is announced, the arrow beside the label is not read out.
  const nameInRail = isRail ? label : undefined
  const accessibleName = opensNewTab
    ? `${label} (opens in a new tab)`
    : nameInRail

  return (
    <RailTooltip isRail={isRail} label={label} isSilent={drag?.isOtherDragged}>
      <Link
        {...drag?.attributes}
        {...drag?.listeners}
        ref={drag?.rowRef}
        style={drag?.style}
        data-drag-link={drag && ''}
        onBlur={drag?.isDragging ? cancelKeyboardDrag : undefined}
        href={href}
        className={cn(
          sidebarRowClass(current !== undefined),
          // iOS shows a preview of the page over a link a finger rests on
          drag && '[-webkit-touch-callout:none]',
          drag?.isDragging && DRAGGED_ROW_CLASS,
          drag?.isOtherDragged && 'pointer-events-none',
        )}
        onClick={onNavigate}
        target={opensNewTab ? '_blank' : undefined}
        aria-label={accessibleName}
        // Color alone marks the page the user is on
        aria-current={current}
      >
        {icon}
        {!isRail && <span>{label}</span>}
        {!isRail && opensNewTab && (
          <ExternalLink className="ml-auto h-3 w-3" aria-hidden="true" />
        )}
      </Link>
    </RailTooltip>
  )
})
