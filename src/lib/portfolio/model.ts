/**
 * What a user can decide about a GitHub repository.
 *
 * The table `repository_portfolio` refuses any other value whoever writes it.
 * `repository-portfolio-constraints.test.ts` fails when this file and the
 * migrations differ, so a new stage needs a migration too.
 */

/** Where a repository stands. One without a row in the table is in `Inbox`. */
export const stages = [
  'Inbox',
  'Active',
  'Polish',
  'Waiting',
  'Someday',
  'Paused',
  'Maintenance',
  'Done',
  'Archived',
] as const
export type Stage = (typeof stages)[number]

/** Highest first, the order a sort by priority uses. */
export const priorities = ['High', 'Normal', 'Low'] as const
export type Priority = (typeof priorities)[number]

/** Characters a next action may have. */
export const NEXT_ACTION_MAX_LENGTH = 280
