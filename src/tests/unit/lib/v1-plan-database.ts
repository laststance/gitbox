/**
 * One repository's project memory, in place of the database
 *
 * The rules of a v1 plan depend on the version check of a write: an update
 * lands only while `updated_at` still is what the writer read. A stub that
 * answers a fixed row to every update would make a lost race look like a
 * write. This one keeps the row, compares the filters of each update with it
 * and moves `updated_at`, as the table and its trigger do.
 *
 * Used by the tests of `v1-plan-core.ts` and of the MCP tools over it, for the
 * links as well: every change that depends on what is stored goes through
 * `changeRepositoryMemory`.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

import type { Database } from '@/lib/supabase/types'

/** The `projectinfo` columns a change reads, writes or must not touch. */
export interface StoredMemory {
  id: string
  user_id: string
  repo_owner: string
  repo_name: string
  github_repo_id: number | null
  note: string | null
  links: unknown
  updated_at: string | null
  v1_definition: string | null
  v1_steps: { text: string; done: boolean }[]
  v1_proof_url: string | null
  v1_release_url: string | null
  v1_approved_at: string | null
  v1_done_at: string | null
}

/** The card and the memory of one repository, as the tests look at them. */
export interface V1PlanDatabase {
  /** What is stored now, `null` when nothing is saved for the repository. */
  memory: StoredMemory | null
  /** The memory of another repository that has the name, or had it. */
  other: Pick<
    StoredMemory,
    'github_repo_id' | 'repo_owner' | 'repo_name'
  > | null
  /** How many inserts and updates changed the row. */
  writes: number
}

/** What an `eq` filter on null compares with: no stored value equals it. */
const MATCHES_NO_ROW = Symbol('= NULL')

/** `laststance/gitbox` with a note and no v1 plan. */
export const GITBOX_MEMORY: StoredMemory = {
  id: 'memory-1',
  user_id: 'user-1',
  repo_owner: 'laststance',
  repo_name: 'gitbox',
  github_repo_id: 42,
  note: 'the note that must survive',
  links: [],
  updated_at: '2026-12-22T00:00:00+00:00',
  v1_definition: null,
  v1_steps: [],
  v1_proof_url: null,
  v1_release_url: null,
  v1_approved_at: null,
  v1_done_at: null,
}

/**
 * A client whose only card is `card-1` of `user-1`, for laststance/gitbox,
 * which GitHub knows as repository 42.
 *
 * @param options.memory - The stored row; `null` when nothing is saved yet.
 * @param options.beforeWrite - Runs before each insert and update looks at
 *   the row: another request that gets there first.
 * @param options.isNameTaken - The memory of repository 7 has the name, so an
 *   insert is refused and the card still sees no row.
 * @param options.cardOfOther - The name on the card of repository 7. Without
 *   it no card stands for that repository.
 * @param options.writeError - What the database answers to every write.
 * @returns The client, and the database behind it to assert on.
 * @example
 * const { supabase, database } = createV1PlanDatabase({ memory: GITBOX_MEMORY })
 * await clearV1DraftCore(supabase, 'user-1', 'card-1')
 * expect(database.memory?.v1_definition).toBeNull()
 */
export function createV1PlanDatabase(options: {
  memory: StoredMemory | null
  beforeWrite?: (database: V1PlanDatabase) => void
  isNameTaken?: boolean
  cardOfOther?: string
  writeError?: { code: string; message: string }
}): { supabase: SupabaseClient<Database>; database: V1PlanDatabase } {
  const database: V1PlanDatabase = {
    memory: options.memory && structuredClone(options.memory),
    other: options.isNameTaken
      ? { github_repo_id: 7, repo_owner: 'laststance', repo_name: 'gitbox' }
      : null,
    writes: 0,
  }

  /** Changes the row the way the trigger lets a write change it. */
  const store = (row: StoredMemory): StoredMemory => {
    database.writes++
    database.memory = {
      ...structuredClone(row),
      updated_at: `2026-12-22T01:00:${String(database.writes).padStart(2, '0')}+00:00`,
    }
    return structuredClone(database.memory)
  }

  const isNameTaken = () => database.other?.repo_name === 'gitbox'

  const from = (table: string) => {
    const filters: Record<string, unknown> = {}
    const collectFilter = (column: string, value: unknown) => {
      filters[column] = value
      return query
    }
    let write: Partial<StoredMemory> | null = null
    const query = {
      select: () => query,
      limit: () => query,
      // `= NULL` matches no row in SQL: only `is` finds a null
      eq: (column: string, value: unknown) =>
        collectFilter(column, value === null ? MATCHES_NO_ROW : value),
      is: collectFilter,
      update: (fields: Partial<StoredMemory>) => {
        write = fields
        return query
      },
      insert: (row: Partial<StoredMemory>) => {
        write = row
        return query
      },
      maybeSingle: async () => {
        // Who has the name laststance/gitbox
        if (table === 'projectinfo') {
          const holder = isNameTaken() ? database.other : database.memory
          return { data: holder && structuredClone(holder), error: null }
        }
        if (table !== 'repocard') throw new Error(`Unexpected read: ${table}`)
        if (filters['github_repo_id'] === 7) {
          return {
            data: options.cardOfOther
              ? { repo_owner: 'laststance', repo_name: options.cardOfOther }
              : null,
            error: null,
          }
        }
        // The card with its repository's memory
        const isCardOfOwner =
          filters['id'] === 'card-1' && filters['board.user_id'] === 'user-1'
        return {
          data: isCardOfOwner
            ? {
                repo_owner: 'laststance',
                repo_name: 'gitbox',
                github_repo_id: 42,
                projectinfo: structuredClone(database.memory),
              }
            : null,
          error: null,
        }
      },
      // An insert, which ends in single()
      single: async () => {
        options.beforeWrite?.(database)
        if (options.writeError) return { data: null, error: options.writeError }
        // The service role has no auth.uid() to fill the column with
        if (write?.user_id !== 'user-1') {
          return {
            data: null,
            error: { code: '23502', message: 'null value in column "user_id"' },
          }
        }
        if (database.memory || isNameTaken()) {
          return {
            data: null,
            error: { code: '23505', message: 'duplicate key value' },
          }
        }
        return {
          data: store({
            ...GITBOX_MEMORY,
            id: 'memory-new',
            note: null,
            github_repo_id: null,
            ...write,
          }),
          error: null,
        }
      },
      // An update, which is awaited
      then: async (resolve: (answer: unknown) => unknown) => {
        // The memory of the other repository gets its new name
        if (
          filters['github_repo_id'] === 7 &&
          filters['user_id'] === 'user-1' &&
          database.other
        ) {
          database.other = { ...database.other, ...write }
          return resolve({ data: null, error: null })
        }
        options.beforeWrite?.(database)
        if (options.writeError) {
          return resolve({ data: null, error: options.writeError })
        }
        const row = database.memory
        const isRowOfVersion =
          row !== null &&
          filters['id'] === row.id &&
          filters['user_id'] === row.user_id &&
          filters['updated_at'] === row.updated_at
        return resolve({
          data: isRowOfVersion ? [store({ ...row, ...write })] : [],
          error: null,
        })
      },
    }
    return query
  }

  return {
    supabase: { from } as unknown as SupabaseClient<Database>,
    database,
  }
}
