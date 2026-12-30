/**
 * Unit Tests: the script before the first paint
 *
 * It holds the rule for the order of the page links a second time, because no
 * module is loaded when it runs. These tests run it as the browser does.
 *
 * @see src/app/theme-init-script.ts
 * @see src/components/Sidebar/order-sidebar-pages.ts
 */

import { runInThisContext } from 'node:vm'

import { afterEach, beforeEach, expect, test } from 'vitest'

import { themeInitScript } from '@/app/theme-init-script'
import { orderSidebarPages } from '@/components/Sidebar/order-sidebar-pages'
import { SIDEBAR_PAGE_IDS } from '@/lib/constants/sidebar-pages'

const root = document.documentElement

function resetRoot(): void {
  localStorage.clear()
  for (const name of ['style', 'class', 'data-theme', 'data-density']) {
    root.removeAttribute(name)
  }
}
beforeEach(resetRoot)
afterEach(resetRoot)

/** Stores settings as the storage middleware does and runs the script. */
function runWith(settings: object): void {
  localStorage.setItem(
    'gitbox-state',
    JSON.stringify({ version: 0, state: { settings } }),
  )
  runInThisContext(themeInitScript)
}

/** The pages by the numbers the script gave them. */
const readDrawnOrder = (): string[] =>
  SIDEBAR_PAGE_IDS.toSorted(
    (first, second) =>
      Number(root.style.getPropertyValue(`--sidebar-order-${first}`)) -
      Number(root.style.getPropertyValue(`--sidebar-order-${second}`)),
  )

// Value: protects=the links do not jump when React takes over: script and function make the same order of the same value; fails_when=one copy of the rule is changed alone; why_new=the rule stands twice; seam=the script is run as text; no_claim=the paint itself, see sidebar-page-order.spec.ts
test.each([
  [['boards', 'vigil', 'favorites', 'inbox', 'cockpit', 'focus']],
  [['cockpit', 'boards', 'inbox', 'focus', 'favorites']],
  [['boards', 'focus', 'cockpit', 'vigil', 'favorites']],
  [['boards', 'calendar', 'boards', 7, null, 'inbox']],
  [['favorites']],
  [[]],
])('draws %j in the order the sidebar has later', (sidebarPageOrder) => {
  runWith({ theme: 'system', sidebarPageOrder })
  expect(readDrawnOrder()).toEqual(orderSidebarPages(sidebarPageOrder))
})

// Value: protects=a stored value that is no list leaves the default order and the theme alone; fails_when=the script throws before it sets the theme; why_new=the order is read first; seam=as above; no_claim=none beyond protects
test('a broken order leaves the links as they are, and the theme is set', () => {
  runWith({ theme: 'rust', compactMode: true, sidebarPageOrder: 'boards' })
  expect(root.getAttribute('style')).toBeNull()
  expect(root.dataset.theme).toBe('rust')
  expect(root.dataset.density).toBe('compact')
  expect(root.classList.contains('dark')).toBe(true)
})
