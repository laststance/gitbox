/**
 * The `repocard` columns the app reads, as a PostgREST select list.
 *
 * Leaves out `user_id`, which only the database uses, so it is never fetched
 * into a page.
 *
 * @example
 * supabase.from('repocard').select(REPO_CARD_COLUMNS)
 */
export const REPO_CARD_COLUMNS =
  'id, board_id, status_id, repo_owner, repo_name, order, meta, created_at, updated_at'

/**
 * The `projectinfo` columns that hold a repository's v1 plan, as a PostgREST
 * select list. {@link toV1Plan} turns them into a plan.
 *
 * @example
 * supabase.from('repocard').select(`id, projectinfo(${V1_PLAN_COLUMNS})`)
 */
export const V1_PLAN_COLUMNS =
  'v1_definition, v1_steps, v1_proof_url, v1_release_url, v1_approved_at, v1_done_at'

/**
 * What a card shows of its repository's memory, as a PostgREST embed: the
 * comment, whether it is shown, the v1 plan, and the links, of which the
 * browser gets the addresses of the type Website only ({@link toWebsiteLinks}).
 *
 * The computed relationship `projectinfo(repocard)` answers the repository's
 * row or `null`. {@link getBoardBundle} and {@link addRepositoriesToBoard}
 * select it next to {@link REPO_CARD_COLUMNS}.
 *
 * @example
 * supabase.from('repocard').select(`${REPO_CARD_COLUMNS}, ${PROJECT_INFO_EMBED}`)
 */
export const PROJECT_INFO_EMBED =
  `projectinfo(comment, comment_color, show_comment, links, ${V1_PLAN_COLUMNS})` as const

/**
 * The cards embedded on a board, pinned to `repocard_board_id_fkey`.
 *
 * `repocard_board_owner_fkey` is a second link between the same tables, so
 * PostgREST refuses `repocard(...)` on a board. {@link BOARD_BUNDLE_SELECT}
 * uses this. Reads that start from a card use {@link BOARD_OF_CARD_RELATION}.
 */
export const CARDS_OF_BOARD_RELATION = 'repocard!repocard_board_id_fkey'

/**
 * The board embedded on a card, pinned to `repocard_board_id_fkey`.
 *
 * Callers append `!inner` and the columns they filter on. Without the key
 * name, `board!inner` is ambiguous with `repocard_board_owner_fkey`.
 */
export const BOARD_OF_CARD_RELATION = 'board!repocard_board_id_fkey'

/**
 * The column embedded on a card, pinned to `repocard_status_id_fkey`.
 *
 * `repocard_status_board_fkey` is a second link between the same tables, so
 * PostgREST refuses a bare `statuslist(...)` on a card.
 */
export const COLUMN_OF_CARD_RELATION = 'statuslist!repocard_status_id_fkey'

/**
 * The one PostgREST select {@link getBoardBundle} sends for a board.
 *
 * Columns, cards and each card's comment, links and v1 plan come back together. The card list
 * stops at the API row cap, so a board with more cards than that is cut off.
 * The database contract test imports this same value.
 *
 * @example
 * supabase.from('board').select(BOARD_BUNDLE_SELECT).eq('id', boardId).maybeSingle()
 */
export const BOARD_BUNDLE_SELECT = `*, statuslist(*), ${CARDS_OF_BOARD_RELATION}(${REPO_CARD_COLUMNS}, ${PROJECT_INFO_EMBED})`
