/**
 * GitBox MCP error envelope
 *
 * The failure shape every tool of `/api/mcp` answers with. Agents self-correct
 * from it: `code` names the refusal and `hints` carries what would fix the
 * call (the boards that exist, the names that matched, the tool to call for
 * valid link types, the placements that do exist).
 *
 * Codes are MCP-local rather than reusing {@link ActionErrorCode}: the action
 * union has `CARD_NOT_FOUND` but none of the board-resolution or link codes
 * these tools need.
 */

/** Refusal codes the GitBox MCP endpoint can return. */
export type McpErrorCode =
  | 'BOARD_NOT_FOUND'
  | 'AMBIGUOUS_BOARD'
  | 'COLUMN_NOT_FOUND'
  | 'AMBIGUOUS_COLUMN'
  | 'CARD_NOT_FOUND'
  | 'AMBIGUOUS_CARD'
  | 'CONFLICT'
  | 'INVALID_LINK_TYPE'
  | 'INVALID_LINK_URL'
  | 'INVALID_NOTE_TEXT'
  | 'INVALID_REPO'
  | 'NOTE_TOO_LONG'
  | 'INVALID_V1_PLAN'
  | 'V1_PROOF_REQUIRED'
  | 'V1_PLAN_APPROVED'
  | 'V1_NO_PLAN'
  | 'V1_NOT_APPROVED'
  | 'V1_PLAN_CHANGED'
  | 'V1_STEP_NOT_FOUND'
  | 'V1_ALREADY_DONE'
  | 'V1_STEPS_LEFT'
  | 'OPERATION_FAILED'
  | 'RATE_LIMITED'
  | 'MCP_DISABLED'
  | 'UNAUTHORIZED'
  | 'INTERNAL'

/** The `{ ok: false, error, code, hints }` envelope of a refused tool call. */
export interface McpErrorEnvelope {
  ok: false
  /** One sentence describing the refusal. */
  error: string
  /** Machine-readable refusal code. */
  code: McpErrorCode
  /** Data that helps the caller fix the call (candidate boards, valid link types, …). */
  hints?: unknown
}

/**
 * Build a refusal envelope.
 *
 * @param code - Machine-readable refusal code.
 * @param error - One sentence describing the refusal.
 * @param hints - Optional data that helps the caller fix the call.
 * @returns The `{ ok: false, error, code, hints }` envelope.
 * @example
 * mcpError('BOARD_NOT_FOUND', 'No board named "Work"', { availableBoards: ['Main'] })
 */
export function mcpError(
  code: McpErrorCode,
  error: string,
  hints?: unknown,
): McpErrorEnvelope {
  return hints === undefined
    ? { ok: false, error, code }
    : { ok: false, error, code, hints }
}

/**
 * What a tool answers when what is saved for another repository keeps the name
 * of the one it was called for (`MEMORY_NAME_TAKEN`).
 *
 * The GitHub token of the MCP server sees public repositories only, and that
 * of the user sees all of theirs, so a save in the app can free the name. The
 * answer does not say more: that GitHub hides a repository from this server
 * tells an agent that it is there.
 *
 * @param message - The sentence of the refusal.
 * @returns The refusal envelope.
 * @example
 * nameTakenError('Memory belongs to another repository')
 */
export function nameTakenError(message: string): McpErrorEnvelope {
  return mcpError('OPERATION_FAILED', message, {
    hint: 'saving the note of this repository in GitBox can free its name: ask the user to do that once, then run the call again',
  })
}
