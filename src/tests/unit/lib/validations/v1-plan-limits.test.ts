/**
 * Unit Tests: the limits of a v1 plan, in SQL and in TypeScript
 *
 * The table refuses a plan that is too long, whoever writes it, and the
 * schemas refuse it before that with a sentence the writer can read. Both
 * hold the numbers. When only one side changes, a plan the app accepts is
 * refused by the database with an error nobody can act on, or the table
 * stores a plan the app would refuse.
 *
 * @see src/lib/validations/project-info.ts
 * @see supabase/migrations/20261222090000_projectinfo_v1_plan.sql
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'vitest'

import {
  V1_DEFINITION_MAX_LENGTH,
  V1_LINK_MAX_LENGTH,
  V1_STEP_MAX_LENGTH,
  V1_STEPS_MAX,
} from '@/lib/validations/project-info'

const MIGRATIONS_DIRECTORY = join(process.cwd(), 'supabase/migrations')

/**
 * The number the newest migration that states a limit gives it, so a later
 * migration that raises a limit is the one the constant is compared with.
 * @param limit - Matches the limit in SQL, with the number as its one group.
 * @returns The number, or NaN when no migration states the limit.
 * @example
 * readLimitFromMigrations(/char_length\(v1_definition\) <= (\d+)/) // => 280
 */
function readLimitFromMigrations(limit: RegExp): number {
  const statedLimits = readdirSync(MIGRATIONS_DIRECTORY)
    .filter((fileName) => fileName.endsWith('.sql'))
    .sort()
    .map((fileName) =>
      readFileSync(join(MIGRATIONS_DIRECTORY, fileName), 'utf8').match(limit),
    )
    .flatMap((match) => (match?.[1] ? [Number(match[1])] : []))
  return statedLimits.at(-1) ?? Number.NaN
}

describe('limits of a v1 plan', () => {
  test.each([
    {
      limit: 'the length of a v1 definition',
      sql: /char_length\(v1_definition\) <= (\d+)/,
      constant: V1_DEFINITION_MAX_LENGTH,
    },
    {
      limit: 'the length of a step',
      sql: /char_length\(step ->> 'text'\) <= (\d+)/,
      constant: V1_STEP_MAX_LENGTH,
    },
    {
      limit: 'the number of steps',
      sql: /jsonb_array_length\(p_steps\) > (\d+)/,
      constant: V1_STEPS_MAX,
    },
    {
      limit: 'the length of a proof link',
      sql: /char_length\(v1_proof_url\) <= (\d+)/,
      constant: V1_LINK_MAX_LENGTH,
    },
    {
      limit: 'the length of a release link',
      sql: /char_length\(v1_release_url\) <= (\d+)/,
      constant: V1_LINK_MAX_LENGTH,
    },
  ])(
    'the table and the schemas refuse at the same number: $limit',
    ({ sql, constant }) => {
      // Act
      const limitOfTheTable = readLimitFromMigrations(sql)

      // Assert
      expect(limitOfTheTable).toBe(constant)
    },
  )
})
