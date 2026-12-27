/**
 * Unit Tests: the Supabase CLI of the workflows
 *
 * `supabase-production.yml` runs the migrations on production as soon as a
 * commit reaches `main`, and `e2e.yml` applies the same migrations before the
 * E2E suite. Each installs the Supabase CLI at a pinned version. A migration
 * is tested with the CLI that later runs it on production only while the two
 * pins are the same, so they are raised together. This file reads both
 * workflows and fails when one pin moves without the other.
 *
 * The production workflow runs after the merge only, so a command that no
 * longer reaches production would be noticed there and nowhere earlier. Since
 * 3.0 the CLI works on the local stack unless a command says `--remote`, and it
 * refuses to change a hosted project without `--yes` when nobody can answer.
 *
 * @see .github/workflows/supabase-production.yml
 * @see .github/workflows/e2e.yml
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'vitest'

describe('the Supabase CLI the workflows install', () => {
  test('is the same version for the production migration and for the E2E suite', () => {
    // Arrange
    const workflowPaths = [
      '.github/workflows/supabase-production.yml',
      '.github/workflows/e2e.yml',
    ]

    // Act
    const pinnedVersions = workflowPaths.map(readSupabaseCliVersion)

    // Assert: raise this value together with both pins and the local CLI
    expect(pinnedVersions).toEqual(['3.8.0', '3.8.0'])
  })

  test('reaches the linked project, and applies migrations without a question', () => {
    // Arrange
    const workflowPath = '.github/workflows/supabase-production.yml'

    // Act
    const commands = readSupabaseCommands(workflowPath)

    // Assert
    expect(commands).toEqual([
      'supabase link --project-ref "$SUPABASE_PROJECT_REF"',
      'supabase migration list --remote',
      'supabase db push --yes --remote',
      'supabase migration list --remote',
    ])
  })
})

/**
 * Lists the Supabase CLI commands a workflow runs, in their order.
 *
 * @param workflowPath - Workflow file, relative to the repository root.
 * @returns One entry for each `run:` line that starts with `supabase`.
 * @example
 * readSupabaseCommands('.github/workflows/supabase-production.yml')
 */
function readSupabaseCommands(workflowPath: string): string[] {
  const workflow = readFileSync(join(process.cwd(), workflowPath), 'utf8')

  return Array.from(
    workflow.matchAll(/^\s+run:\s*(supabase .+)$/gm),
    ([, command = '']) => command,
  )
}

/**
 * Reads the version a workflow hands to its `supabase/setup-cli` step.
 *
 * @param workflowPath - Workflow file, relative to the repository root.
 * @returns The pinned version, or `'not pinned'` when the step is missing or
 * has no `version:` of its own (the action would then install the latest).
 * @example
 * readSupabaseCliVersion('.github/workflows/e2e.yml') // => '3.8.0'
 */
function readSupabaseCliVersion(workflowPath: string): string {
  const workflow = readFileSync(join(process.cwd(), workflowPath), 'utf8')

  // From the setup step up to the next step of the job
  const setupStepStart = workflow.indexOf('uses: supabase/setup-cli@')
  if (setupStepStart === -1) return 'not pinned'
  const nextStepStart = workflow.indexOf('\n      - ', setupStepStart)
  const setupStep = workflow.slice(
    setupStepStart,
    nextStepStart === -1 ? undefined : nextStepStart,
  )

  return /^\s+version:\s*(\S+)\s*$/m.exec(setupStep)?.[1] ?? 'not pinned'
}
