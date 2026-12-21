/**
 * Puts the values the page loaded over those restored while it was open.
 *
 * A repository added on this page brings its comment and its v1 plan back
 * before the next load, and neither is in the page the server sent. A later
 * load has what the database holds. The restored value must not hide it: the
 * board would keep showing the comment from the moment the card was added.
 * Called by {@link BoardPageClient} for the comments and the v1 plans the
 * cards read.
 *
 * @param serverValues - Values on the page the server just sent, by card id.
 * @param restoredValues - Values of cards added since that page was sent.
 * @returns The values to show. A card only the restored map has keeps that value.
 * @example
 * mergeRestoredValues(
 *   { 'card-1': { comment: 'from the server', color: 'blue' } },
 *   { 'card-1': { comment: 'from the add', color: 'primary' } },
 * )
 * // => { 'card-1': { comment: 'from the server', color: 'blue' } }
 */
export function mergeRestoredValues<Value>(
  serverValues: Record<string, Value>,
  restoredValues: Record<string, Value>,
): Record<string, Value> {
  return { ...restoredValues, ...serverValues }
}
