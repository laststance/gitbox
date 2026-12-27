/**
 * Tabs Component
 *
 * One panel at a time, chosen by a row of tabs. Built on the Radix UI Tabs
 * primitive, which brings the keys of a tab list: the list is one tab stop,
 * Left and Right go to the tab before and after in the order of the page (also
 * when the row wraps), Home and End to the first and the last. A tab that gets
 * the focus shows its panel at once.
 *
 * Subcomponents: TabsList, TabsTrigger, TabsContent
 */

'use client'

import * as TabsPrimitive from '@radix-ui/react-tabs'
import {
  memo,
  type ComponentPropsWithoutRef,
  type ComponentRef,
  type Ref,
} from 'react'

import { cn } from '@/lib/utils'

/**
 * Holds which tab is chosen. Used controlled by {@link BoardSettingsDialog},
 * which goes back to the first tab when it closes.
 *
 * @example
 * <Tabs value={tab} onValueChange={(value) => setTab(value)}>
 *   <TabsList aria-label="Settings">
 *     <TabsTrigger value="general">General</TabsTrigger>
 *     <TabsTrigger value="cards">Cards</TabsTrigger>
 *   </TabsList>
 *   <TabsContent value="general">…</TabsContent>
 *   <TabsContent value="cards">…</TabsContent>
 * </Tabs>
 */
const Tabs = TabsPrimitive.Root

/** The row of tabs. Tabs that do not fit in one row take a second one. */
const TabsList = memo(function TabsList({
  className,
  ref,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.List> & {
  ref?: Ref<ComponentRef<typeof TabsPrimitive.List>>
}) {
  return (
    <TabsPrimitive.List
      ref={ref}
      className={cn(
        'border-border flex flex-wrap gap-1 border-b pb-2',
        className,
      )}
      {...props}
    />
  )
})

/**
 * One tab. 40px high for a mouse and 44px for a finger: the tab itself grows,
 * so the targets of two rows never lie over each other.
 */
const TabsTrigger = memo(function TabsTrigger({
  className,
  ref,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> & {
  ref?: Ref<ComponentRef<typeof TabsPrimitive.Trigger>>
}) {
  return (
    <TabsPrimitive.Trigger
      ref={ref}
      className={cn(
        'text-muted-foreground hover:text-foreground hover:bg-muted flex items-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium transition-colors pointer-coarse:min-h-11',
        'focus-visible:ring-ring ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none',
        // Not the filled look of a button: a panel has its own main action
        'data-[state=active]:bg-accent data-[state=active]:text-accent-foreground',
        className,
      )}
      {...props}
    />
  )
})

/**
 * What one tab shows. Tab goes from the row of tabs to the panel itself, so a
 * keyboard can scroll it and a screen reader starts at its top.
 */
const TabsContent = memo(function TabsContent({
  className,
  ref,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Content> & {
  ref?: Ref<ComponentRef<typeof TabsPrimitive.Content>>
}) {
  return (
    <TabsPrimitive.Content
      ref={ref}
      className={cn(
        'focus-visible:ring-ring ring-offset-background rounded-md focus-visible:ring-2 focus-visible:ring-offset-4 focus-visible:outline-none',
        className,
      )}
      {...props}
    />
  )
})

export { Tabs, TabsList, TabsTrigger, TabsContent }
