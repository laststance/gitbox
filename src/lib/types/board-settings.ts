/**
 * Board Settings Types
 *
 * Type definitions for board-level settings stored in board.settings JSON column.
 * Used for card display customization and future board-specific preferences.
 *
 * @see https://github.com/laststance/gitbox/issues/20 (Phase 5)
 */

import type {
  COMMENT_FONT_SIZES,
  COMMENT_FONT_WEIGHTS,
} from '@/components/Board/CommentDisplay'

/**
 * Comment text settings (font size and weight only)
 * Border color is now per-comment, not board-wide.
 */
export interface CommentTextSettings {
  /** Font size for comment text */
  fontSize: keyof typeof COMMENT_FONT_SIZES
  /** Font weight for comment text */
  fontWeight: keyof typeof COMMENT_FONT_WEIGHTS
}

/**
 * Card display settings for RepoCards on the board
 */
export interface CardDisplaySettings {
  /** Show GitHub repository description on cards */
  showGitHubDescription: boolean
  /** Show inline comment on cards */
  showComment: boolean
  /** Text style settings for comment display (font size/weight) */
  commentText: CommentTextSettings
}

/**
 * Root board settings object stored in board.settings JSON column
 */
export interface BoardSettings {
  /** Card display customization */
  cardDisplay?: CardDisplaySettings
  /** Whether to show the board subtitle in the header (default: true) */
  showSubtitle?: boolean
}

/**
 * Default comment text settings
 */
export const DEFAULT_COMMENT_TEXT_SETTINGS: CommentTextSettings = {
  fontSize: 'sm',
  fontWeight: 'normal',
}

/**
 * Default card display settings
 */
export const DEFAULT_CARD_DISPLAY_SETTINGS: CardDisplaySettings = {
  showGitHubDescription: true,
  showComment: true,
  commentText: DEFAULT_COMMENT_TEXT_SETTINGS,
}

/**
 * Default board settings
 */
export const DEFAULT_BOARD_SETTINGS: BoardSettings = {
  cardDisplay: DEFAULT_CARD_DISPLAY_SETTINGS,
  showSubtitle: true,
}

/**
 * Parse board settings from JSON, applying defaults for missing values
 *
 * @param json - Raw JSON from database (may be null or partial)
 * @returns Complete BoardSettings with defaults applied
 *
 * @example
 * const settings = parseBoardSettings(board.settings)
 * console.log(settings.cardDisplay.showComment) // always defined
 */
export function parseBoardSettings(json: unknown): BoardSettings {
  if (!json || typeof json !== 'object') {
    return DEFAULT_BOARD_SETTINGS
  }

  const raw = json as Record<string, unknown>
  const cardDisplay = raw.cardDisplay as
    Partial<CardDisplaySettings> | undefined

  const commentText = cardDisplay?.commentText

  return {
    cardDisplay: {
      showGitHubDescription:
        cardDisplay?.showGitHubDescription ??
        DEFAULT_CARD_DISPLAY_SETTINGS.showGitHubDescription,
      showComment:
        cardDisplay?.showComment ?? DEFAULT_CARD_DISPLAY_SETTINGS.showComment,
      commentText: {
        fontSize:
          commentText?.fontSize ??
          DEFAULT_CARD_DISPLAY_SETTINGS.commentText.fontSize,
        fontWeight:
          commentText?.fontWeight ??
          DEFAULT_CARD_DISPLAY_SETTINGS.commentText.fontWeight,
      },
    },
    showSubtitle:
      typeof raw.showSubtitle === 'boolean'
        ? raw.showSubtitle
        : DEFAULT_BOARD_SETTINGS.showSubtitle,
  }
}

/** The card display settings a save changes: any part of them, on both levels. */
export type CardDisplayChanges = Partial<
  Omit<CardDisplaySettings, 'commentText'>
> & { commentText?: Partial<CommentTextSettings> }

/**
 * The card display settings that differ from the saved ones.
 *
 * The Cards tab of Board Settings sends only these. It used to send every
 * setting it showed, and a tab that was opened earlier put back what another
 * tab had changed since (issue #371).
 *
 * @param saved - The settings the board shows.
 * @param chosen - The settings the user sees in the dialog.
 * @returns The settings to save, or `null` when the two are alike.
 *
 * @example
 * findCardDisplayChanges(saved, { ...saved, showComment: false })
 * // => { showComment: false }
 */
export function findCardDisplayChanges(
  saved: CardDisplaySettings,
  chosen: CardDisplaySettings,
): CardDisplayChanges | null {
  const commentText: Partial<CommentTextSettings> = {}
  if (chosen.commentText.fontSize !== saved.commentText.fontSize) {
    commentText.fontSize = chosen.commentText.fontSize
  }
  if (chosen.commentText.fontWeight !== saved.commentText.fontWeight) {
    commentText.fontWeight = chosen.commentText.fontWeight
  }

  const changes: CardDisplayChanges = {}
  if (chosen.showGitHubDescription !== saved.showGitHubDescription) {
    changes.showGitHubDescription = chosen.showGitHubDescription
  }
  if (chosen.showComment !== saved.showComment) {
    changes.showComment = chosen.showComment
  }
  if (Object.keys(commentText).length > 0) changes.commentText = commentText

  return Object.keys(changes).length > 0 ? changes : null
}
