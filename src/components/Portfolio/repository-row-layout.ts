/**
 * Repository Row Layout
 *
 * Where the parts of a row stand, for {@link RepositoryRow} and for its
 * placeholder. In a file without `'use client'`: the skeleton of the page is
 * drawn by the server, where a string of a Client Component's file is a
 * reference and no string.
 */

/**
 * The columns of a wide list and the lines of a narrow one. Between the two
 * the stage stands at the end of the first line, on a phone in a line of its
 * own. The list asks for its own width and not for the window's: the sidebar
 * takes a part of that. From 64rem on the column of the last push has room for
 * "Human commit 11mo ago" in one line; before that the names need it more.
 * {@link RepositoryRowSkeletons} has the same.
 */
export const ROW_GRID_CLASS =
  'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 compact:py-1.5 @md:grid-cols-[auto_minmax(0,1fr)_auto_auto] @4xl:grid-cols-[auto_minmax(0,1fr)_6rem_7rem_5.5rem_9rem_9rem_auto] @4xl:gap-x-4 @5xl:grid-cols-[auto_minmax(0,1fr)_6rem_9rem_5.5rem_9rem_9rem_auto]'

/** Where the stage and the button of the details stand while the row has lines. */
export const ROW_STAGE_CLASS =
  '@max-md:col-span-2 @max-md:col-start-2 @md:@max-4xl:col-start-3 @md:@max-4xl:row-start-1'
export const ROW_DETAILS_CLASS =
  '@max-md:col-start-3 @md:@max-4xl:col-start-4 @max-4xl:row-start-1'

/** The ring of a focused checkbox, set off from its dark edge as on a menu. */
export const CHECKBOX_FOCUS_CLASS =
  'ring-offset-card focus-visible:ring-2 focus-visible:ring-offset-2'
