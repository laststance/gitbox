/**
 * Unit Tests: the order of the page links in the sidebar
 *
 * What is stored can be from another version of the app, or broken. Every page
 * keeps its link all the same.
 *
 * @see src/components/Sidebar/order-sidebar-pages.ts
 */

import { expect, test } from 'vitest'

import { orderSidebarPages } from '@/components/Sidebar/order-sidebar-pages'

const DEFAULT_ORDER = [
  'inbox',
  'focus',
  'cockpit',
  'vigil',
  'boards',
  'favorites',
]

// Value: protects=every page has one link, in the order of the user; fails_when=a page is lost or stands twice, or a new page lands at the end for whoever has an order; why_new=new rule; seam=none; no_claim=how the links are drawn
test.each([
  { name: 'nothing', stored: undefined, order: DEFAULT_ORDER },
  { name: 'no array', stored: { 0: 'boards' }, order: DEFAULT_ORDER },
  { name: 'an empty array', stored: [], order: DEFAULT_ORDER },
  {
    name: 'every page',
    stored: ['boards', 'vigil', 'favorites', 'inbox', 'cockpit', 'focus'],
    order: ['boards', 'vigil', 'favorites', 'inbox', 'cockpit', 'focus'],
  },
  {
    name: 'an order from before Vigil, which goes behind Project Cockpit',
    stored: ['cockpit', 'boards', 'inbox', 'focus', 'favorites'],
    order: ['cockpit', 'vigil', 'boards', 'inbox', 'focus', 'favorites'],
  },
  {
    name: 'an order without the first page, which goes to the front',
    stored: ['boards', 'focus', 'cockpit', 'vigil', 'favorites'],
    order: ['inbox', 'boards', 'focus', 'cockpit', 'vigil', 'favorites'],
  },
  {
    name: 'ids nobody knows and one that stands twice',
    stored: ['boards', 'calendar', 'boards', 7, null, 'inbox'],
    order: ['boards', 'favorites', 'inbox', 'focus', 'cockpit', 'vigil'],
  },
])('with $name stored', ({ stored, order }) => {
  expect(orderSidebarPages(stored)).toEqual(order)
})
