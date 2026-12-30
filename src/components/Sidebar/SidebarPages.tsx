/**
 * Sidebar Pages
 *
 * The page links of the sidebar, which the user can drag into an order of
 * their own. The order is kept in this browser.
 */

'use client'

import {
  closestCenter,
  DndContext,
  KeyboardCode,
  KeyboardSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type KeyboardCodes,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import {
  restrictToParentElement,
  restrictToVerticalAxis,
} from '@dnd-kit/modifiers'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Crosshair,
  Eye,
  Gauge,
  Inbox,
  LayoutDashboard,
  Star,
} from 'lucide-react'
import { usePathname } from 'next/navigation'
import {
  memo,
  useMemo,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react'

import { useOffPageIds } from '@/components/PageSwitches'
import { useMounted } from '@/hooks/use-mounted'
import { ROUTES } from '@/lib/constants/routes'
import {
  SIDEBAR_PAGE_IDS,
  SIDEBAR_PAGES,
  type SidebarPageId,
} from '@/lib/constants/sidebar-pages'
import {
  selectSidebarPageOrder,
  setSidebarPageOrder,
} from '@/lib/redux/slices/settingsSlice'
import { useAppDispatch, useAppSelector } from '@/lib/redux/store'
import { ignoreClickAfterLift } from '@/lib/utils/ignore-click-after-lift'
import {
  OwnElementMouseSensor,
  OwnElementTouchSensor,
} from '@/lib/utils/own-element-sensors'

import { NavItem, type CurrentRow } from './NavItem'
import { orderSidebarPages } from './order-sidebar-pages'

const ICONS: Record<SidebarPageId, ReactNode> = {
  inbox: <Inbox className="h-4 w-4 shrink-0" />,
  focus: <Crosshair className="h-4 w-4 shrink-0" />,
  cockpit: <Gauge className="h-4 w-4 shrink-0" />,
  vigil: <Eye className="h-4 w-4 shrink-0" />,
  boards: <LayoutDashboard className="h-4 w-4 shrink-0" />,
  favorites: <Star className="h-4 w-4 shrink-0" />,
}

/** A press has to move, and a finger to rest, as on a board. */
const MOUSE_OPTIONS = { activationConstraint: { distance: 8 } }
const TOUCH_OPTIONS = { activationConstraint: { delay: 200, tolerance: 6 } }

/** Enter lifts nothing: on a row at rest it opens the page. */
const KEYBOARD_CODES: KeyboardCodes = {
  start: [KeyboardCode.Space],
  end: [KeyboardCode.Space, KeyboardCode.Enter],
  cancel: [KeyboardCode.Esc, KeyboardCode.Tab],
}
const KEYBOARD_OPTIONS = {
  keyboardCodes: KEYBOARD_CODES,
  coordinateGetter: sortableKeyboardCoordinates,
}

const MODIFIERS = [restrictToVerticalAxis, restrictToParentElement]

/** Heard on each link, after its name. */
const DRAG_INSTRUCTIONS = {
  draggable:
    'Press Space to pick it up. The up and down arrow keys move it, Space drops it, and Escape puts it back.',
}

interface SidebarPagesProps {
  /** The rail shows the icons alone. */
  isRail: boolean
  /** Called when a link is chosen, before the page changes. */
  onNavigate: () => void
  /**
   * Holds whether a link is being moved, for the Escape of {@link Sidebar}. A
   * ref: the key arrives before anything could be drawn.
   */
  isDraggingRef: RefObject<boolean>
}

/**
 * The page links, between Search and the settings of {@link Sidebar}.
 *
 * A link is moved by a mouse, by a finger that rests on it and by keyboard,
 * and opens its page on a click. {@link ignoreClickAfterLift} takes the click
 * at the end of a drag away.
 *
 * The server knows no order. Until React has taken over, the links stand in
 * the default order and are drawn by the numbers the script before the first
 * paint has set (`src/app/theme-init-script.ts`).
 *
 * A page the user has turned off has no link here ({@link useOffPageIds}).
 *
 * @example
 * <SidebarPages isRail={isRail} onNavigate={closeOverPage} isDraggingRef={isPageDraggedRef} />
 */
export const SidebarPages = memo(function SidebarPages({
  isRail,
  onNavigate,
  isDraggingRef,
}: SidebarPagesProps) {
  const pathname = usePathname()
  const isMounted = useMounted()
  const dispatch = useAppDispatch()
  const storedOrder = useAppSelector(selectSidebarPageOrder)
  const order = useMemo(() => orderSidebarPages(storedOrder), [storedOrder])
  const offPageIds = useOffPageIds()
  // Until React has taken over, the order of the server
  const shownPageIds = useMemo(
    () =>
      (isMounted ? order : SIDEBAR_PAGE_IDS).filter(
        (id) => !offPageIds.includes(id),
      ),
    [isMounted, order, offPageIds],
  )
  const announcements = useMemo(
    () => describeDrag(shownPageIds),
    [shownPageIds],
  )
  const sensors = useSensors(
    useSensor(OwnElementMouseSensor, MOUSE_OPTIONS),
    useSensor(OwnElementTouchSensor, TOUCH_OPTIONS),
    // Not the one of the board, which leaves every key on a link to the link
    useSensor(KeyboardSensor, KEYBOARD_OPTIONS),
  )

  const drop = ({ active, over }: DragEndEvent): void => {
    isDraggingRef.current = false
    // In the whole order: a page that is off keeps its place there
    const from = findPlace(order, active.id)
    const to = over ? findPlace(order, over.id) : from
    if (from !== to) dispatch(setSidebarPageOrder(arrayMove(order, from, to)))
  }

  return (
    <DndContext
      // Without an id the server and the browser each count their own
      id="sidebar-pages"
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={MODIFIERS}
      accessibility={{
        announcements,
        screenReaderInstructions: DRAG_INSTRUCTIONS,
        // dnd-kit would take the focus back from a field that ended the drag.
        // On a drop the link keeps it: React puts it back on a row it moved
        restoreFocus: false,
        // Its texts are no part of the navigation. They are drawn after mount
        container: isMounted ? document.body : undefined,
      }}
      onDragStart={() => {
        isDraggingRef.current = true
        ignoreClickAfterLift()
      }}
      onDragEnd={drop}
      onDragCancel={() => {
        isDraggingRef.current = false
      }}
    >
      <SortableContext
        items={shownPageIds}
        strategy={verticalListSortingStrategy}
      >
        {/* A column of its own: a link cannot be moved above Search */}
        <div className="flex flex-col gap-0.5">
          {shownPageIds.map((id) => (
            <SortablePageLink
              key={id}
              id={id}
              current={findCurrentRow(id, pathname)}
              isRail={isRail}
              isMounted={isMounted}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  )
})

interface SortablePageLinkProps {
  id: SidebarPageId
  current: CurrentRow
  isRail: boolean
  /** `false` while the links stand in the order of the server. */
  isMounted: boolean
  onNavigate: () => void
}

/** One page link with what dnd-kit needs. */
const SortablePageLink = memo(function SortablePageLink({
  id,
  current,
  isRail,
  isMounted,
  onNavigate,
}: SortablePageLinkProps) {
  const {
    active,
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    attributes: { role: 'link', roleDescription: 'sortable link' },
  })
  const style: CSSProperties = isMounted
    ? { transform: CSS.Translate.toString(transform), transition }
    : { order: `var(--sidebar-order-${id}, 0)` }

  return (
    <NavItem
      href={SIDEBAR_PAGES[id].route}
      icon={ICONS[id]}
      label={SIDEBAR_PAGES[id].label}
      current={current}
      isRail={isRail}
      onNavigate={onNavigate}
      drag={{
        rowRef: setNodeRef,
        attributes,
        listeners,
        style,
        isDragging,
        isOtherDragged: active !== null && !isDragging,
      }}
    />
  )
})

/**
 * How a page link stands to the page the user is on.
 *
 * @param id - The page of the link.
 * @param pathname - Path of the page the user is on.
 * @returns `page` for that page. `true` for Boards on a board and on the page
 *   that creates one, which have no link of their own.
 * @example
 * findCurrentRow('boards', '/board/8f0e…')      // => 'true'
 * findCurrentRow('boards', '/boards/favorites') // => undefined, it has its own link
 */
function findCurrentRow(id: SidebarPageId, pathname: string): CurrentRow {
  if (pathname === SIDEBAR_PAGES[id].route) return 'page'
  const isBelowBoards =
    pathname.startsWith('/board/') || pathname === ROUTES.BOARDS_NEW
  return id === 'boards' && isBelowBoards ? 'true' : undefined
}

/** The place of a link from 0. dnd-kit hands back the ids it was given. */
function findPlace(
  order: readonly SidebarPageId[],
  id: UniqueIdentifier,
): number {
  return order.findIndex((pageId) => pageId === id)
}

/** What a screen reader says while a link is moved. */
function describeDrag(order: readonly SidebarPageId[]): Announcements {
  const nameOf = (id: UniqueIdentifier): string => {
    const pageId = order[findPlace(order, id)]
    return pageId ? SIDEBAR_PAGES[pageId].label : String(id)
  }
  const placeOf = (id: UniqueIdentifier): string =>
    `place ${findPlace(order, id) + 1} of ${order.length}`

  return {
    onDragStart: ({ active }) =>
      `Picked up ${nameOf(active.id)} at ${placeOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      `${nameOf(active.id)} is at ${placeOf((over ?? active).id)}.`,
    onDragEnd: ({ active, over }) =>
      `${nameOf(active.id)} was dropped at ${placeOf((over ?? active).id)}.`,
    onDragCancel: ({ active }) =>
      `${nameOf(active.id)} is back at ${placeOf(active.id)}.`,
  }
}
