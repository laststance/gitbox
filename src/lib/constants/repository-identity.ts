/**
 * Repository Identity Constants
 *
 * Text about confirming a repository with GitHub that the add answers and the
 * MCP Server guide explains, so the guide never quotes words nobody sees.
 */

/**
 * What a user or an agent reads when GitHub did not confirm a repository:
 * the name is wrong, the token cannot read it or has expired, or GitHub gave
 * no answer. Thrown by {@link addRepositoriesToBoardCore}, for the
 * Add Repositories picker and for the MCP tool `add_repository_to_board`.
 * The guide on `/docs/mcp` lists it with what to do.
 */
export const REPOSITORY_UNCONFIRMED_MESSAGE =
  'Could not confirm the repository with GitHub. Try again.'
