/**
 * Unit Tests: the values of repository_portfolio, in SQL and in TypeScript
 *
 * The table refuses an unknown stage, an unknown priority and a next action
 * that is too long, whoever writes it. The pages offer the values of
 * src/lib/portfolio/model.ts. When only one side changes, a page offers a
 * stage the database refuses, or the table stores one no page can show.
 *
 * @see src/lib/portfolio/model.ts
 * @see supabase/migrations/20261225150941_repository_portfolio.sql
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'vitest'

import {
  NEXT_ACTION_MAX_LENGTH,
  priorities,
  stages,
} from '@/lib/portfolio/model'

const MIGRATIONS_DIRECTORY = join(process.cwd(), 'supabase/migrations')

/**
 * What the newest migration that adds a constraint puts into it, so a later
 * migration that changes a list is the one the constants are compared with.
 * @param constraint - Matches the constraint in SQL, its content as one group.
 * @returns The content, or an empty string when no migration adds it.
 * @example
 * readConstraint(/repository_portfolio_priority_known\s+CHECK \(priority IN \(([^)]*)\)/gi)
 * // => "'High', 'Normal', 'Low'"
 */
function readConstraint(constraint: RegExp): string {
  const contents = readdirSync(MIGRATIONS_DIRECTORY)
    .filter((fileName) => fileName.endsWith('.sql'))
    .sort()
    .flatMap((fileName) => [
      ...readFileSync(join(MIGRATIONS_DIRECTORY, fileName), 'utf8').matchAll(
        constraint,
      ),
    ])
  return contents.at(-1)?.[1] ?? ''
}

/**
 * The quoted values of an SQL list, in their order.
 * @param list - Text between the parentheses of `IN (...)`.
 * @returns The values without quotes.
 * @example
 * readQuotedValues("'High', 'Low'") // => ['High', 'Low']
 */
function readQuotedValues(list: string): string[] {
  return [...list.matchAll(/'([^']*)'/g)].map(([, value]) => value ?? '')
}

describe('values of repository_portfolio', () => {
  test('the table takes the stages the pages offer, and no other', () => {
    // Act
    const stagesOfTheTable = readQuotedValues(
      readConstraint(
        /repository_portfolio_stage_known\s+CHECK \(stage IN \(([^)]*)\)/gi,
      ),
    )

    // Assert
    expect(stagesOfTheTable).toEqual([...stages])
  })

  test('the table takes the priorities the pages offer, and no other', () => {
    // Act
    const prioritiesOfTheTable = readQuotedValues(
      readConstraint(
        /repository_portfolio_priority_known\s+CHECK \(priority IN \(([^)]*)\)/gi,
      ),
    )

    // Assert
    expect(prioritiesOfTheTable).toEqual([...priorities])
  })

  test('the table refuses a next action at the length the pages stop at', () => {
    // Act
    const limitOfTheTable = readConstraint(
      /repository_portfolio_next_action_length\s+CHECK \(char_length\(next_action\) <= (\d+)\)/gi,
    )

    // Assert
    expect(Number(limitOfTheTable)).toBe(NEXT_ACTION_MAX_LENGTH)
  })
})
