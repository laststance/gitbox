/**
 * Vigil Row Layout
 *
 * Where the parts of a row stand, for {@link VigilRow} and its placeholder. In
 * a file without `'use client'`: the skeleton of the page is drawn by the
 * server, where a string of a Client Component's file is a reference and no
 * string.
 */

/**
 * The columns of a wide list: CI, name, 13 weeks, reason, last real commit,
 * details. On a narrow one the weeks and the reason go below the name. The
 * list asks for its own width: the sidebar takes a part of the window's.
 */
export const VIGIL_ROW_GRID_CLASS =
  'grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2 px-4 py-3 compact:py-1.5 @4xl:grid-cols-[auto_minmax(0,1fr)_8rem_minmax(0,1.3fr)_6.5rem_auto] @4xl:gap-x-4'

/** The 13 weeks and the reason, each in a line of its own while the row has lines. */
export const VIGIL_ROW_LINE_CLASS =
  '@max-4xl:col-span-3 @max-4xl:col-start-2 @max-4xl:row-auto'

/** Age and details, at the end of the first line while the row has lines. */
export const VIGIL_ROW_AGE_CLASS = '@max-4xl:col-start-3 @max-4xl:row-start-1'
export const VIGIL_ROW_DETAILS_CLASS =
  '@max-4xl:col-start-4 @max-4xl:row-start-1'
