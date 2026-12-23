/**
 * What a press of Hide Comment or Show Comment stores for a card.
 *
 * The press asks for the opposite of what is on screen. When that is what the
 * board setting Inline Comment says anyway, nothing of the card's own is
 * stored, so a later change of the setting reaches the card again. Called by
 * {@link RepoCard}.
 *
 * @param isShownNow - Whether the card shows its comment section now.
 * @param isShownByBoard - The board setting Inline Comment.
 * @returns
 * - `null`: follow the board
 * - `true` or `false`: show or hide it, whatever the board says
 * @example
 * showCommentAfterPress(true, true) // => false (Hide Comment on a board that shows comments)
 * showCommentAfterPress(false, true) // => null (Show Comment on that board)
 */
export function showCommentAfterPress(
  isShownNow: boolean,
  isShownByBoard: boolean,
): boolean | null {
  const isShownNext = !isShownNow
  return isShownNext === isShownByBoard ? null : isShownNext
}
