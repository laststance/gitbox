/**
 * Repository Portfolio Server Action
 *
 * Stores what the user decided about repositories on GitHub: stage, priority
 * and next action. Nothing is written to GitHub.
 */

'use server'

import { z } from 'zod'

import {
  MAX_REPOSITORIES_PER_SAVE,
  NEXT_ACTION_MAX_LENGTH,
  priorities,
  stages,
  type PortfolioChange,
} from '@/lib/portfolio/model'
import { didDatabaseRefuse } from '@/lib/utils/did-database-refuse'

import { withAuthResultRateLimit } from './auth-guard'
import { ActionUserError, type ActionResult } from './types'

const githubRepoIdsSchema = z
  .array(z.int().positive(), 'Choose the repositories to change.')
  .min(1, 'Choose the repositories to change.')
  .max(
    MAX_REPOSITORIES_PER_SAVE,
    'Change 5,000 repositories at most at a time.',
  )

const changeSchema = z
  .strictObject({
    stage: z.enum(stages, 'Choose a stage from the list.'),
    priority: z.enum(priorities, 'Choose a priority from the list.'),
    nextAction: z
      .string()
      .trim()
      .max(
        NEXT_ACTION_MAX_LENGTH,
        `The next action must be ${NEXT_ACTION_MAX_LENGTH} characters or less.`,
      ),
  })
  .partial()
  .refine(
    (change) => Object.values(change).some((value) => value !== undefined),
    'Nothing to save.',
  )

/** What a save wrote. */
interface SavedPortfolioChange {
  change: PortfolioChange
  /**
   * Taken after the write, by the clock of the server: data that was read
   * later holds the change ({@link collectChanges}).
   */
  savedAt: number
}

/**
 * Saves one decision for one or many repositories.
 *
 * Writes the named fields only: a new stage keeps the next action and the
 * priority of each repository. All rows are stored or none. The ids are not
 * checked against GitHub: a row is visible to its user alone, and one for a
 * repository the user does not have is never shown.
 *
 * Called by {@link usePortfolio}.
 *
 * @param githubRepoIds - GitHub's numeric repository ids, 1 to 5,000. A
 *   repeated id counts once.
 * @param change - The fields to write.
 * @returns The change as it was stored, the next action without the spaces
 *   around it, and when. Or the reason it was refused.
 * @example
 * await saveRepositoryPortfolio([1, 2], { stage: 'Active' })
 * // => { success: true, data: { change: { stage: 'Active' }, savedAt: 1798380000000 } }
 * await saveRepositoryPortfolio([1], {})
 * // => { success: false, error: 'Nothing to save.' }
 */
export async function saveRepositoryPortfolio(
  githubRepoIds: number[],
  change: PortfolioChange,
): Promise<ActionResult<SavedPortfolioChange>> {
  return withAuthResultRateLimit(
    'repositoryPortfolio',
    async (supabase, claims) => {
      const ids = parseOrExplain(githubRepoIdsSchema, githubRepoIds)
      const { stage, priority, nextAction } = parseOrExplain(
        changeSchema,
        change,
      )

      // A field that was not named must not be in the row: the upsert writes
      // every column it is given
      const columns = {
        ...(stage !== undefined && { stage }),
        ...(priority !== undefined && { priority }),
        ...(nextAction !== undefined && { next_action: nextAction }),
      }
      const { error } = await supabase.from('repository_portfolio').upsert(
        Array.from(new Set(ids), (id) => ({
          user_id: claims.sub,
          github_repo_id: id,
          ...columns,
        })),
        // A new row takes the defaults of the table for the other columns
        { onConflict: 'user_id,github_repo_id', defaultToNull: false },
      )
      if (error && didDatabaseRefuse(error)) {
        throw new Error(`Failed to save the portfolio: ${error.message}`)
      }
      if (error) {
        // The answer got lost behind the write, or the write on its way
        throw new ActionUserError(
          'Could not confirm that the change was saved.',
          'PORTFOLIO_SAVE_UNCONFIRMED',
        )
      }

      return {
        change: {
          ...(stage !== undefined && { stage }),
          ...(priority !== undefined && { priority }),
          ...(nextAction !== undefined && { nextAction }),
        },
        savedAt: Date.now(),
      }
    },
  )
}

/** Checks what the browser sent; the first problem is what the user reads. */
function parseOrExplain<Output>(
  schema: z.ZodType<Output>,
  input: unknown,
): Output {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    throw new ActionUserError(
      parsed.error.issues[0]?.message ?? 'Nothing to save.',
    )
  }
  return parsed.data
}
