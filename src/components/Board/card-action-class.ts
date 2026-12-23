/**
 * One look for the small buttons at the foot of a card: Comment, Note and
 * v1 Plan.
 *
 * They stand in one row and lead to the three things a card can hold, so
 * none of them is louder than the others. 28px is the least height a mouse
 * hits without aiming; a finger gets 44px. The icon is 6px from its word and
 * not 8px as on a larger button: so the three fit on one line of the
 * narrowest card (280px column), with twice that between them. The 4px at
 * either side are room for the focus ring, taken back by the margin. Used by
 * {@link RepoCard} and, for a card without a comment, by
 * {@link CommentDisplay}.
 *
 * @example
 * ```tsx
 * <button type="button" className={CARD_ACTION_CLASS}>
 *   <StickyNote className={CARD_ACTION_ICON_CLASS} aria-hidden />
 *   Note
 * </button>
 * ```
 */
export const CARD_ACTION_CLASS =
  'text-muted-foreground hover:text-foreground focus-visible:ring-ring -mx-1 inline-flex min-h-7 items-center gap-1.5 rounded-sm px-1 text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11'

/** The icon in front of the word of such a button. */
export const CARD_ACTION_ICON_CLASS = 'size-3.5 shrink-0'
