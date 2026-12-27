/**
 * What Project Cockpit and its skeleton share. Not a Client Component: the
 * skeleton is drawn by the server, which cannot read a string from a file
 * that says `'use client'`.
 */

import { memo } from 'react'

/** One column on a phone, three beside the sidebar of a wide window. */
export const COCKPIT_GRID_CLASS =
  'grid gap-4 compact:gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3'

/** The box of {@link CockpitCard}, {@link LostCard} and {@link CockpitCardSkeletons}. */
export const COCKPIT_CARD_CLASS =
  'bg-card compact:gap-2 compact:p-3 flex min-w-0 flex-col gap-3 rounded-lg border p-4 text-sm shadow-sm'

/** Title of the page. */
export const CockpitHeader = memo(function CockpitHeader() {
  return (
    <header>
      <h1 className="text-3xl font-bold">Project Cockpit</h1>
      <p className="text-muted-foreground mt-2">
        Next action, note and services of each repository on your boards.
      </p>
    </header>
  )
})
