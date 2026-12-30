/**
 * Project Info Core Logic
 *
 * Internal module containing the types, validation, and core functions for
 * project info operations. The note, links and comment belong to the user and
 * the repository, not to the card (issue #216): a `projectinfo` row outlives
 * the card. A confirmed GitHub id is its identity; until then the row is keyed
 * by `user_id` and `repo_key` (lowercase `owner/name`).
 * Every function still takes the id of the RepoCard the browser has, reads
 * the repository that card holds and works on that repository's row.
 *
 * NOT a 'use server' module — imported by `project-info.ts`, which is.
 *
 * @see project-info.ts for the server action wrappers
 */

import * as Sentry from '@sentry/nextjs'
import type { SupabaseClient } from '@supabase/supabase-js'

import {
  BOARD_OF_CARD_RELATION,
  V1_PLAN_COLUMNS,
} from '@/lib/constants/board-bundle'
import { lookupRepositoryByGitHubId } from '@/lib/github/verify-repository-identity'
import { createClient } from '@/lib/supabase/server'
import type {
  Database,
  Tables,
  TablesInsert,
  TablesUpdate,
  CommentColor,
} from '@/lib/supabase/types'
import {
  linksAreTheSame,
  mergeNoteEdits,
  type NoteAndLinks,
} from '@/lib/utils/merge-note-edits'
import { notesAreTheSame } from '@/lib/utils/slate-utils'
import { toRepoIdentifier } from '@/lib/utils/to-repo-identifier'
import {
  noteSchema,
  commentSchema,
  commentColorSchema,
  commentVisibilitySchema,
  noteAndLinksSchema,
  projectLinkUrlSchema,
  DEFAULT_COMMENT_COLOR,
} from '@/lib/validations/project-info'

import { isUniqueViolation } from './repo-card-duplicates'
import { ActionUserError, type ActionErrorCode } from './types'

type ProjectInfoInsert = TablesInsert<'projectinfo'>

/**
 * Column PostgREST upserts a memory on when no row has the GitHub id yet.
 * `user_id` is sent explicitly (the service role has no `auth.uid()` default),
 * `repo_key` by the database from `repo_owner` and `repo_name`.
 */
const PROJECT_INFO_CONFLICT_TARGET = 'user_id,repo_key'

/**
 * The memory that already carries this repository's confirmed GitHub id.
 *
 * A rename changes `owner/name`, so that row is no longer found by
 * `repo_key`. Called before a write so the note stays on the row instead of
 * inserting a second one the partial unique index rejects.
 *
 * @param supabase - Server client of the signed-in user.
 * @param ownerId - The user whose memory the write may touch.
 * @param githubRepoId - The id GitHub confirmed for the card.
 * @returns The memory id, or `null` when this id has no row yet. `error` is
 *   set when the read itself failed; the caller must not insert past it.
 * @example
 * await findMemoryIdByGitHubRepoId(supabase, 'user-1', 42)
 * // => { id: 'memory-1', error: null }
 */
async function findMemoryIdByGitHubRepoId(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  githubRepoId: number,
): Promise<{ id: string | null; error: { message: string } | null }> {
  const { data, error } = await supabase
    .from('projectinfo')
    .select('id')
    .eq('user_id', ownerId)
    .eq('github_repo_id', githubRepoId)
    .maybeSingle()

  if (error) return { id: null, error }
  return { id: data?.id ?? null, error: null }
}

/**
 * The memory stored under this owner/name, whatever GitHub id it carries.
 *
 * Called when no memory has the card's id yet, before an upsert on
 * `repo_key`. A row with a different confirmed id is another repository
 * that used to have this name, and must not be overwritten.
 *
 * @param supabase - Server client of the signed-in user.
 * @param ownerId - The user whose memory the write may touch.
 * @param repository - The card's owner and name.
 * @returns The id on that row, whether a row exists, and a read error.
 * @example
 * await findMemoryByRepoKey(supabase, 'user-1', repository)
 * // => { githubRepoId: null, found: false, error: null }
 */
async function findMemoryByRepoKey(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  repository: Pick<ProjectInfoInsert, 'repo_owner' | 'repo_name'>,
): Promise<{
  githubRepoId: number | null
  found: boolean
  error: { message: string } | null
}> {
  const { data, error } = await supabase
    .from('projectinfo')
    .select('github_repo_id')
    .eq('user_id', ownerId)
    .eq(
      'repo_key',
      toRepoIdentifier(repository.repo_owner, repository.repo_name),
    )
    .maybeSingle()

  if (error) return { githubRepoId: null, found: false, error }
  if (!data) return { githubRepoId: null, found: false, error: null }
  return {
    githubRepoId:
      typeof data.github_repo_id === 'number' ? data.github_repo_id : null,
    found: true,
    error: null,
  }
}

/**
 * Whether this name's memory is a different repository's.
 *
 * @param githubRepoId - The id on the row, when it has one.
 * @param cardGitHubRepoId - The id GitHub confirmed for the card.
 * @returns `true` when writing here would attach another repository's note.
 * @example
 * memoryBelongsToAnotherRepository(99, 42) // => true
 */
function memoryBelongsToAnotherRepository(
  githubRepoId: number | null,
  cardGitHubRepoId: number,
): boolean {
  return githubRepoId !== null && githubRepoId !== cardGitHubRepoId
}

/** What an agent or the user reads when the name stays taken. */
const NAME_TAKEN_MESSAGE = 'Memory belongs to another repository'

/** What became of the name a repository needs for its memory. */
type NameRelease =
  | { outcome: 'free' }
  | { outcome: 'taken' }
  | { outcome: 'failed'; error: { message: string } }

/**
 * Takes the name of a card's repository back from the memory of another one.
 *
 * The other repository had the name before it was renamed on GitHub. Its memory
 * moves to the name it has now: that of its card, or without a card the one
 * GitHub gives it. Called by {@link writeRepositoryMemory} before a first save,
 * and by {@link changeRepositoryMemory} after the database refused an insert.
 *
 * Every query names the owner: the service-role client of the MCP route is not
 * scoped by row level security.
 *
 * @param supabase - Client scoped to the caller (session or service role).
 * @param ownerId - The user whose memory the write may touch.
 * @param repository - The card's owner, name and confirmed id.
 * @param githubToken - Token of the MCP server, for a caller without cookies.
 *   It is not the user's, so a repository that GitHub does not call public
 *   counts as one it does not show.
 * @returns
 * - `free`: no other repository's memory has the name (any more)
 * - `taken`: it keeps the name. GitHub did not say what the other repository
 *   is called now, it is called that, or its new name is taken too
 * - `failed`: the database did not answer, or refused
 * @example
 * await freeNameOfRepository(supabase, 'user-1', repository)
 * // => { outcome: 'free' }
 */
async function freeNameOfRepository(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  repository: CardRepository['repository'],
  githubToken?: string,
): Promise<NameRelease> {
  // Without an id the row with this name is the card's own
  if (typeof repository.github_repo_id !== 'number') return { outcome: 'free' }

  const byName = await findMemoryByRepoKey(supabase, ownerId, repository)
  if (byName.error) return { outcome: 'failed', error: byName.error }
  const otherGitHubRepoId = byName.githubRepoId
  if (
    otherGitHubRepoId === null ||
    !memoryBelongsToAnotherRepository(
      otherGitHubRepoId,
      repository.github_repo_id,
    )
  ) {
    return { outcome: 'free' }
  }

  const { data: otherCard, error: cardError } = await supabase
    .from('repocard')
    .select(`repo_owner, repo_name, ${BOARD_OF_CARD_RELATION}!inner()`)
    .eq('github_repo_id', otherGitHubRepoId)
    .eq('board.user_id', ownerId)
    .limit(1)
    .maybeSingle()
  if (cardError) return { outcome: 'failed', error: cardError }

  const newName = otherCard
    ? { repo_owner: otherCard.repo_owner, repo_name: otherCard.repo_name }
    : await lookUpNewName(otherGitHubRepoId, githubToken)
  if (
    !newName ||
    toRepoIdentifier(newName.repo_owner, newName.repo_name) ===
      toRepoIdentifier(repository.repo_owner, repository.repo_name)
  ) {
    return { outcome: 'taken' }
  }

  const { error } = await supabase
    .from('projectinfo')
    .update(newName)
    .eq('user_id', ownerId)
    .eq('github_repo_id', otherGitHubRepoId)
  if (isUniqueViolation(error)) return { outcome: 'taken' }
  if (error) return { outcome: 'failed', error }
  return { outcome: 'free' }
}

/**
 * What GitHub calls a repository without a card now, `null` when the caller
 * may not hear it. Called by {@link freeNameOfRepository}.
 */
async function lookUpNewName(
  githubRepoId: number,
  githubToken: string | undefined,
): Promise<{ repo_owner: string; repo_name: string } | null> {
  // The cookie path keeps the historic one-argument call: an explicit
  // trailing `undefined` does not match `toHaveBeenCalledWith(99)` in
  // the unit tests.
  const answer = githubToken
    ? await lookupRepositoryByGitHubId(githubRepoId, githubToken)
    : await lookupRepositoryByGitHubId(githubRepoId)
  if (answer.outcome !== 'confirmed') return null
  const { owner, name, visibility } = answer.repository
  if (githubToken && visibility !== 'public') return null
  return { repo_owner: owner, repo_name: name }
}

/**
 * Create or update the memory of the repository a card holds.
 *
 * When the card has a confirmed id and a memory already has it, that row is
 * updated. The `user_id,repo_key` upsert runs only when no memory has the id,
 * which is a first save or a card whose id is not confirmed yet.
 *
 * @param supabase - Server client of the signed-in user.
 * @param ownerId - The user whose memory the write may touch.
 * @param repository - The card's owner, name and confirmed id.
 * @param fields - The note, comment or color this save changes.
 * @returns The database error, or `null` when the write was accepted.
 * @example
 * await writeRepositoryMemory(supabase, 'user-1', repository, { note: 'a' })
 */
export async function writeRepositoryMemory(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  repository: CardRepository['repository'],
  fields: Omit<
    ProjectInfoInsert,
    'repo_owner' | 'repo_name' | 'github_repo_id'
  >,
): Promise<{ error: { message: string } | null }> {
  const githubRepoId = repository.github_repo_id
  // A confirmed id is the row. Updating it by name would insert a duplicate.
  if (typeof githubRepoId === 'number') {
    const found = await findMemoryIdByGitHubRepoId(
      supabase,
      ownerId,
      githubRepoId,
    )
    if (found.error) return found
    if (found.id) {
      // Not its name: the database keeps that of the card (trigger
      // `keep_memory_with_card`), and here another memory may have it
      const { error } = await supabase
        .from('projectinfo')
        .update(fields)
        .eq('id', found.id)
        .eq('user_id', ownerId)
      return { error }
    }

    const name = await freeNameOfRepository(supabase, ownerId, repository)
    if (name.outcome === 'failed') return { error: name.error }
    if (name.outcome === 'taken') {
      return { error: { message: NAME_TAKEN_MESSAGE } }
    }
  }

  const { error } = await supabase.from('projectinfo').upsert(
    {
      repo_owner: repository.repo_owner,
      repo_name: repository.repo_name,
      // A null or missing id must not overwrite a confirmed one on the
      // conflict row — leave the column out so the upsert keeps it.
      ...(typeof repository.github_repo_id === 'number'
        ? { github_repo_id: repository.github_repo_id }
        : {}),
      // `user_id` explicitly: the service-role client has no `auth.uid()`
      // to fill the column default, and a null `user_id` fails the upsert.
      user_id: ownerId,
      ...fields,
    },
    { onConflict: PROJECT_INFO_CONFLICT_TARGET },
  )
  return { error }
}

/**
 * How many times a guarded write reads the memory and tries before it gives
 * up. Every write moves the version, so a comment saved at the same moment
 * costs one round.
 */
const MEMORY_WRITE_MAX_ATTEMPTS = 3

/** A memory row as its last read found it. */
interface MemoryVersion {
  id: string
  /** `projectinfo.updated_at`: a trigger moves it on every write. */
  updatedAt: string | null
}

/**
 * Updates a memory row only while it still is the version the caller read.
 *
 * For a write that depends on what it read (links merged into the saved ones,
 * a step ticked in the saved plan). A write that landed in between leaves
 * this one without a row, so nothing is lost: {@link changeRepositoryMemory}
 * reads again.
 *
 * @param supabase - Client scoped to the caller (session or service role).
 * @param ownerId - The user whose memory the write may touch.
 * @param memory - The id and version of the row as the caller read it.
 * @param fields - The columns this write changes, and no other.
 * @returns
 * - `written`: the row after the write
 * - `written: null` without an `error`: another write came first
 * - `error`: the database refused the write
 * @example
 * await updateMemoryIfUnchanged(supabase, 'user-1', memory, { links })
 * // => { written: null, error: null } when a note was saved meanwhile
 */
async function updateMemoryIfUnchanged(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  memory: MemoryVersion,
  fields: TablesUpdate<'projectinfo'>,
) {
  const update = supabase
    .from('projectinfo')
    .update(fields)
    .eq('id', memory.id)
    .eq('user_id', ownerId)
  // `eq` cannot match a null, `is` can
  const { data, error } = await (
    memory.updatedAt === null
      ? update.is('updated_at', null)
      : update.eq('updated_at', memory.updatedAt)
  ).select(CHANGED_MEMORY_COLUMNS)

  return { written: data?.[0] ?? null, error }
}

/** The columns {@link changeRepositoryMemory} reads and returns. */
const CHANGED_MEMORY_COLUMNS =
  `id, updated_at, note, links, ${V1_PLAN_COLUMNS}` as const

/** What {@link changeRepositoryMemory} shows of a memory row. */
export type ChangedMemory = Pick<
  Tables<'projectinfo'>,
  | 'id'
  | 'updated_at'
  | 'note'
  | 'links'
  | 'v1_definition'
  | 'v1_steps'
  | 'v1_proof_url'
  | 'v1_release_url'
  | 'v1_approved_at'
  | 'v1_done_at'
>

/**
 * Changes the memory of a card's repository, starting from what is stored.
 *
 * For a write that depends on what it finds: links merged into the saved ones,
 * a paragraph after the saved note, a step ticked in the saved plan. It reads the memory the card shows, asks
 * `change` what to store, and writes only while the row still is the one it
 * read. When another write came first, it reads and asks again, so nothing is
 * written over. A repository without a memory gets a row by a plain insert,
 * because the upsert of {@link writeRepositoryMemory} would write over a row
 * made meanwhile. When the database refuses the insert, the name is taken back
 * from a repository that had it before ({@link freeNameOfRepository}).
 *
 * Called by {@link changeV1Plan} and by the MCP tools `add_project_links` and
 * `append_project_note`.
 *
 * @param params.supabase - Client scoped to the caller (session or service role).
 * @param params.ownerId - The user the card must belong to.
 * @param params.cardId - A card of the repository.
 * @param params.change - Gets the stored memory, `null` when there is none.
 *   Returns the columns to write and no other, or `null` to write nothing. It
 *   can be asked more than once.
 * @param params.githubToken - Bearer to send GitHub instead of the cookie
 *   token (the MCP route has no cookies).
 * @returns
 * - `stored`: `memory` is the row as the database holds it now, `null` when
 *   there is none and `change` asked for none
 * - `conflict`: other writes came first {@link MEMORY_WRITE_MAX_ATTEMPTS}
 *   times; nothing was written and the call can be made again
 * @throws {@link ActionUserError} when the card is gone (`CARD_NOT_FOUND`) or
 *   the memory of another repository keeps the name (`MEMORY_NAME_TAKEN`); a
 *   plain `Error` with the database's error as `cause` when that fails.
 * @example
 * await changeRepositoryMemory({
 *   supabase, ownerId: 'user-1', cardId: 'card-1',
 *   change: (memory) => ({ links: [...normalizeLinks(memory?.links), link] }),
 * })
 */
export async function changeRepositoryMemory(params: {
  supabase: SupabaseClient<Database>
  ownerId: string
  cardId: string
  change: (memory: ChangedMemory | null) => TablesUpdate<'projectinfo'> | null
  githubToken?: string
}): Promise<
  { outcome: 'stored'; memory: ChangedMemory | null } | { outcome: 'conflict' }
> {
  const { supabase, ownerId, cardId, change, githubToken } = params

  for (let attempt = 0; attempt < MEMORY_WRITE_MAX_ATTEMPTS; attempt++) {
    const { data: card, error: readError } = await supabase
      .from('repocard')
      .select(
        `repo_owner, repo_name, github_repo_id, ${BOARD_OF_CARD_RELATION}!inner(), projectinfo(${CHANGED_MEMORY_COLUMNS})`,
      )
      .eq('id', cardId)
      .eq('board.user_id', ownerId)
      .maybeSingle()
    if (readError) {
      throw new Error('Failed to read project info', { cause: readError })
    }
    if (!card) throw new ActionUserError('Card not found', 'CARD_NOT_FOUND')

    const memory = card.projectinfo
    const fields = change(memory)
    if (!fields) return { outcome: 'stored', memory }

    if (memory) {
      const { written, error } = await updateMemoryIfUnchanged(
        supabase,
        ownerId,
        { id: memory.id, updatedAt: memory.updated_at },
        fields,
      )
      if (error) {
        throw new Error('Failed to save project info', { cause: error })
      }
      if (written) return { outcome: 'stored', memory: written }
      continue
    }

    const repository = {
      repo_owner: card.repo_owner,
      repo_name: card.repo_name,
      github_repo_id: card.github_repo_id,
    }
    const { data: created, error } = await supabase
      .from('projectinfo')
      // The service role has no auth.uid() to fill the column with
      .insert({ ...repository, user_id: ownerId, ...fields })
      .select(CHANGED_MEMORY_COLUMNS)
      .single()
    if (!error) return { outcome: 'stored', memory: created }
    if (!isUniqueViolation(error)) {
      throw new Error('Failed to save project info', { cause: error })
    }

    // A row has the name. The next read shows it when it is this
    // repository's: another request made it since
    const name = await freeNameOfRepository(
      supabase,
      ownerId,
      repository,
      githubToken,
    )
    if (name.outcome === 'failed') {
      throw new Error('Failed to save project info', { cause: name.error })
    }
    if (name.outcome === 'taken') {
      throw new ActionUserError(NAME_TAKEN_MESSAGE, 'MEMORY_NAME_TAKEN')
    }
  }

  return { outcome: 'conflict' }
}

// ========================================
// Types
// ========================================

/**
 * Project link with flexible type
 *
 * The `type` field can be:
 * - A built-in preset value (e.g., 'vercel', 'sentry', 'notion')
 * - A user-defined custom preset value (e.g., 'my-service')
 * - Legacy values from old format ('production', 'tracking', 'supabase')
 */
export interface ProjectLink {
  url: string
  type: string
}

/**
 * Data shape for project info operations
 */
export interface ProjectInfoData {
  note: string
  comment?: string
  links: ProjectLink[]
  /**
   * When the saved note was last written (`projectinfo.updated_at`).
   * A read sets it, and it is null when nothing is saved for the repository.
   * A write leaves it out.
   */
  updatedAt?: string | null
}

/**
 * Comment data returned by batch comment fetches
 */
export interface CommentData {
  comment: string
  color: CommentColor
  /**
   * Whether the card shows the comment (`projectinfo.show_comment`). `null`
   * follows the board's setting Inline Comment.
   */
  showComment: boolean | null
}

/**
 * Refuses a project-info read or write with a sentence the Note dialog or
 * the comment editor can show.
 *
 * {@link getProjectInfo} and the write actions run inside the auth guards,
 * which replace any other thrown message with a generic one. These sentences
 * are already safe: a missing card, a validation message, or a write the
 * database refused. The Note dialog puts a save's message in its toast, so
 * the sentence has to survive the guard. Called by the validators, by
 * {@link readCardRepository}, and by each write.
 *
 * @param message - What the user reads.
 * @param errorCode - Set when the client has to tell this refusal from the
 *   others. A missing card is `CARD_NOT_FOUND`: the Note dialog keeps the
 *   draft under the repository and does not say to open the same card.
 * @throws {@link ActionUserError} always.
 * @example
 * explainToUser('Card not found', 'CARD_NOT_FOUND')
 */
function explainToUser(message: string, errorCode?: ActionErrorCode): never {
  throw new ActionUserError(message, errorCode)
}

/**
 * Reports a project-info read or write the database refused, then refuses
 * it with the sentence the dialog shows.
 *
 * The auth guard does not report an {@link ActionUserError}, and it replaces
 * any other thrown error with one generic sentence. The PostgREST code
 * (42703 while a migration is deploying, 42501, 23514) would be lost.
 * Called when a project-info read or write gets an error that is not a
 * missing card: a note read, a note save, a comment save, a color change
 * or a comment delete.
 *
 * @param message - What the user reads.
 * @param error - The error PostgREST returned. `code` is sent to Sentry.
 * @throws {@link ActionUserError} always.
 * @example
 * reportDatabaseRefusal('Failed to save project information', error)
 */
function reportDatabaseRefusal(
  message: string,
  error: { message: string; code?: string },
): never {
  Sentry.captureException(new Error(message, { cause: error }), {
    extra: { code: error.code },
  })
  explainToUser(message)
}

// ========================================
// Validation
// ========================================

/**
 * Validate note content using Zod schema.
 * @throws Error if validation fails
 */
function validateNote(note: string): boolean {
  const result = noteSchema.safeParse(note)
  if (!result.success) {
    explainToUser(result.error.issues[0]?.message || 'Invalid note')
  }
  return true
}

/**
 * Validate comment content using Zod schema.
 * @throws Error if validation fails
 */
function validateComment(comment: string): boolean {
  const result = commentSchema.safeParse(comment)
  if (!result.success) {
    explainToUser(result.error.issues[0]?.message || 'Invalid comment')
  }
  return true
}

/**
 * Validate comment color using Zod schema.
 * @throws Error if validation fails
 */
function validateCommentColor(color: string): color is CommentColor {
  const result = commentColorSchema.safeParse(color)
  if (!result.success) {
    explainToUser(`Invalid comment color: ${color}`)
  }
  return true
}

/**
 * Validate a comment's visibility using Zod schema. A signed-in browser can
 * send anything.
 * @throws Error if validation fails
 */
function validateCommentVisibility(showComment: boolean | null): void {
  if (!commentVisibilitySchema.safeParse(showComment).success) {
    explainToUser('Invalid comment visibility')
  }
}

/**
 * Validate URL using Zod schema.
 * @throws Error if validation fails
 */
function validateUrl(url: string): boolean {
  const result = projectLinkUrlSchema.safeParse(url)
  if (!result.success) {
    explainToUser(result.error.issues[0]?.message || 'Invalid URL')
  }
  return true
}

// ========================================
// Utility
// ========================================

/** The lists of links from before the link types, in the order they are read. */
const LEGACY_LINK_TYPES = ['production', 'tracking', 'supabase'] as const

/**
 * Old links format (for backward compatibility): one list of addresses for
 * each of {@link LEGACY_LINK_TYPES}. The column takes any JSON, so a list is
 * known only once it is checked.
 */
type LegacyLinksJson = Partial<
  Record<(typeof LEGACY_LINK_TYPES)[number], unknown>
>

/**
 * Normalize links from DB to array format
 *
 * Handles both old format (categorized object) and new format (array of objects).
 * This ensures backward compatibility during the transition period.
 *
 * @param links - Links data from database (could be old or new format)
 * @returns Normalized array of ProjectLink objects
 *
 * @example
 * // Old format input:
 * normalizeLinks({ production: ['url1'], tracking: ['url2'] })
 * // Returns: [{ type: 'production', url: 'url1' }, { type: 'tracking', url: 'url2' }]
 *
 * // New format input:
 * normalizeLinks([{ type: 'vercel', url: 'url1' }])
 * // Returns: [{ type: 'vercel', url: 'url1' }]
 */
export function normalizeLinks(links: unknown): ProjectLink[] {
  if (!links) {
    return []
  }

  // New format: array of objects
  if (Array.isArray(links)) {
    return links
      .filter(
        (link): link is { type: string; url: string } =>
          typeof link === 'object' &&
          link !== null &&
          typeof link.type === 'string' &&
          typeof link.url === 'string',
      )
      .map((link) => ({ type: link.type, url: link.url }))
  }

  // Old format: categorized object { production: [...], tracking: [...], supabase: [...] }
  if (typeof links === 'object' && links !== null) {
    const oldFormat: LegacyLinksJson = links
    // Checked: the board reads this for each card, and one row that holds
    // something else would keep the whole board from opening
    return LEGACY_LINK_TYPES.flatMap((type) => {
      const urls = oldFormat[type]
      return Array.isArray(urls)
        ? urls
            .filter((url: unknown) => typeof url === 'string')
            .map((url) => ({ type, url }))
        : []
    })
  }

  return []
}

// ========================================
// Core Functions
// ========================================

/** The repository a card holds, and whose memory a write may touch. */
interface CardRepository {
  /** The card's `repo_owner` and `repo_name`, as a `projectinfo` row names them. */
  repository: Pick<
    ProjectInfoInsert,
    'repo_owner' | 'repo_name' | 'github_repo_id'
  >
  /** The owner of the card's board: the user whose row a write touches. */
  ownerId: string
}

/**
 * Read the repository a card holds, and its owner, as the signed-in user.
 *
 * Row level security returns the user's own cards and boards only, so a card
 * of someone else reads as missing. Called before every write: the write is
 * keyed by the repository, and the database accepts it only while the user has
 * a card for that repository. The owner comes from the board join, the way
 * app code reads ownership.
 *
 * @param supabase - Server client of the signed-in user.
 * @param repoCardId - The RepoCard ID the browser sent.
 * @returns The card's repository and the id of the user who owns it.
 * @throws "Card not found" when the card does not exist or belongs to someone
 *   else; "Failed to read the card" when the read itself failed.
 * @example
 * await readCardRepository(supabase, 'card-1')
 * // => { repository: { repo_owner: 'laststance', repo_name: 'gitbox' }, ownerId: 'user-1' }
 */
export async function readCardRepository(
  supabase: SupabaseClient<Database>,
  repoCardId: string,
): Promise<CardRepository> {
  const { data: card, error } = await supabase
    .from('repocard')
    .select(
      `repo_owner, repo_name, github_repo_id, ${BOARD_OF_CARD_RELATION}!inner(user_id)`,
    )
    .eq('id', repoCardId)
    .single()

  // PGRST116: no row, so the card is gone or not the user's
  if (error?.code === 'PGRST116') {
    explainToUser('Card not found', 'CARD_NOT_FOUND')
  }
  if (error) {
    reportDatabaseRefusal('Failed to read the card', error)
  }

  return {
    repository: {
      repo_owner: card.repo_owner,
      repo_name: card.repo_name,
      // Omit an unconfirmed id so a later save does not wipe one that exists
      ...(typeof card.github_repo_id === 'number'
        ? { github_repo_id: card.github_repo_id }
        : {}),
    },
    ownerId: card.board.user_id,
  }
}

/**
 * Get the project info of the repository a RepoCard holds.
 *
 * One request: the card embeds its repository's row through the computed
 * relationship `projectinfo(repocard)`, an object or `null`.
 *
 * @param repoCardId - The RepoCard ID to look up
 * @returns
 * - The note, comment and links of the repository
 * - Empty values when nothing is saved for it
 * @throws "Card not found" when the card is gone or not the user's: the
 *   repository's note may still exist, so the Note dialog must not open an
 *   empty editor over it; "Failed to fetch project information" otherwise
 *
 * @example
 * const info = await getProjectInfoCore('card-uuid-123')
 */
export async function getProjectInfoCore(
  repoCardId: string,
): Promise<ProjectInfoData | null> {
  const supabase = await createClient()

  const { data: card, error } = await supabase
    .from('repocard')
    .select('projectinfo(note, comment, links, updated_at)')
    .eq('id', repoCardId)
    .single()

  if (error) {
    // PGRST116: no card (or not the user's). Its repository's note outlives
    // it, so this is no empty note
    if (error.code === 'PGRST116') {
      explainToUser('Card not found', 'CARD_NOT_FOUND')
    }
    reportDatabaseRefusal('Failed to fetch project information', error)
  }

  const projectInfo = card.projectinfo

  return {
    note: projectInfo?.note || '',
    comment: projectInfo?.comment || '',
    links: normalizeLinks(projectInfo?.links),
    updatedAt: projectInfo?.updated_at ?? null,
  }
}

/**
 * What became of a save of the note dialog. Both carry the note and the links
 * as they are stored now.
 *
 * - `stored`: with what was added elsewhere meanwhile, if anything
 * - `changed`: nothing was written. The note was changed elsewhere since the
 *   dialog read it, and only the user can choose between the two
 */
export type NoteSave = NoteAndLinks & { outcome: 'stored' | 'changed' }

/**
 * Save the note and the links of the repository a RepoCard holds.
 *
 * Another tab or an AI agent can have saved the note since the dialog read it.
 * What only one side changed is kept, and text that was added to the end comes
 * after the typed text ({@link mergeNoteEdits}).
 *
 * @param supabase - Client of the signed-in user.
 * @param ownerId - The user the card must belong to.
 * @param repoCardId - The RepoCard ID.
 * @param data - What the user made of the note and the links.
 * @param base - The note and the links the dialog started from.
 * @returns The {@link NoteSave}. `changed` also when the typed and the added
 *   text together are longer than a note may be.
 * @throws {@link ActionUserError}: the validation message when the note, the
 *   comment or a URL is invalid; "Card not found" (`CARD_NOT_FOUND`); "Failed
 *   to save project information" when the database refused; a request to reload
 *   the page when it was loaded before the dialog sent `base`.
 * @example
 * await upsertProjectInfoCore(supabase, 'user-1', 'card-1',
 *   { note: 'One, typed', links: [] },
 *   { note: 'One', links: [] },
 * ) // => { outcome: 'stored', note: 'One, typed', links: [] }
 */
export async function upsertProjectInfoCore(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  repoCardId: string,
  data: ProjectInfoData,
  base: NoteAndLinks,
): Promise<NoteSave> {
  // Validation
  validateNote(data.note)
  if (data.comment !== undefined) {
    validateComment(data.comment)
  }
  data.links.forEach((link) => {
    if (link.url) {
      validateUrl(link.url)
    }
  })
  const typed: NoteAndLinks = {
    note: data.note,
    links: data.links
      .filter((link) => link.url && link.url.trim() !== '')
      .map((link) => ({ type: link.type, url: link.url })),
  }
  // A signed-in browser can send anything. This is compared, never written
  const started = noteAndLinksSchema.safeParse(base)
  if (!started.success) {
    explainToUser('This page is out of date. Reload it to save the note')
  }

  // Of the last round: the change can be asked for more than once
  let isUsersChoice = false
  const change = (
    memory: ChangedMemory | null,
  ): TablesUpdate<'projectinfo'> | null => {
    const saved: NoteAndLinks = {
      note: memory?.note ?? '',
      links: normalizeLinks(memory?.links),
    }
    const { note, links } = mergeNoteEdits({
      base: started.data,
      typed,
      saved,
    })
    isUsersChoice = note === null
    if (note === null) return null
    // Stored already: a repeated save moves no version
    if (
      data.comment === undefined &&
      notesAreTheSame(note, saved.note) &&
      linksAreTheSame(links, saved.links)
    ) {
      return null
    }
    return {
      note,
      // Plain literals so `links` satisfies the `Json` column type
      links: links.map(({ type, url }) => ({ type, url })),
      ...(data.comment !== undefined && { comment: data.comment }),
    }
  }

  let result: Awaited<ReturnType<typeof changeRepositoryMemory>>
  try {
    result = await changeRepositoryMemory({
      supabase,
      ownerId,
      cardId: repoCardId,
      change,
    })
  } catch (error) {
    if (
      error instanceof ActionUserError &&
      error.errorCode === 'CARD_NOT_FOUND'
    ) {
      throw error
    }
    return reportDatabaseRefusal(
      'Failed to save project information',
      toDatabaseError(error),
    )
  }
  if (result.outcome === 'conflict') {
    throw new ActionUserError(
      'The note kept changing while it was saved. Try again.',
    )
  }
  return {
    outcome: isUsersChoice ? 'changed' : 'stored',
    note: result.memory?.note ?? '',
    links: normalizeLinks(result.memory?.links),
  }
}

/** The error of the database behind a failure, or the failure itself. */
function toDatabaseError(error: unknown): { message: string; code?: string } {
  const cause = error instanceof Error ? (error.cause ?? error) : error
  return typeof cause === 'object' && cause !== null && 'message' in cause
    ? (cause as { message: string; code?: string })
    : { message: String(cause) }
}

/**
 * Update the comment of the repository a RepoCard holds.
 *
 * It creates the row when nothing is saved yet and otherwise changes the
 * comment (and the color, when given) and leaves the note and the links
 * alone. A row that already has the card's GitHub id is updated in place.
 *
 * @param repoCardId - The RepoCard ID
 * @param comment - New comment text (max 2000 chars)
 * @param color - Optional color for the comment
 * @throws The validation message when the comment or color is invalid;
 *   "Card not found" or "Failed to read the card" from the card read;
 *   "Failed to update comment" when the database refused the write.
 *
 * @example
 * await updateCommentCore('card-1', 'Updated comment text', 'blue')
 */
export async function updateCommentCore(
  repoCardId: string,
  comment: string,
  color?: CommentColor,
): Promise<void> {
  const supabase = await createClient()

  validateComment(comment)
  if (color) {
    validateCommentColor(color)
  }

  const { repository, ownerId } = await readCardRepository(supabase, repoCardId)

  const { error } = await writeRepositoryMemory(supabase, ownerId, repository, {
    comment,
    // Without a color a new row takes the column default (primary)
    ...(color && { comment_color: color }),
  })

  if (error) {
    reportDatabaseRefusal('Failed to update comment', error)
  }
}

/**
 * Update the comment color of the repository a RepoCard holds.
 *
 * @param repoCardId - The RepoCard ID
 * @param color - New color to set
 * @throws The validation message when the color is invalid; "Card not found"
 *   or "Failed to read the card" from the card read; "Failed to update comment
 *   color" when the database refused the write.
 *
 * @example
 * await updateCommentColorCore('card-1', 'blue')
 */
export async function updateCommentColorCore(
  repoCardId: string,
  color: CommentColor,
): Promise<void> {
  const supabase = await createClient()

  validateCommentColor(color)

  const { repository, ownerId } = await readCardRepository(supabase, repoCardId)

  const { error } = await writeRepositoryMemory(supabase, ownerId, repository, {
    comment_color: color,
  })

  if (error) {
    reportDatabaseRefusal('Failed to update comment color', error)
  }
}

/**
 * Say whether cards show the comment of the repository a RepoCard holds.
 *
 * Called by the Server Action `updateCommentVisibility`, for Hide Comment and
 * Show Comment in a card's menu. The text and the color stay. Like them, the
 * choice belongs to the repository and comes back with its card.
 *
 * @param repoCardId - The RepoCard ID
 * @param showComment - `true` shows it, `false` hides it, `null` follows the
 *   board's setting Inline Comment
 * @throws The validation message when `showComment` is no boolean or `null`;
 *   "Card not found" or "Failed to read the card" from the card read; "Failed
 *   to update comment visibility" when the database refused the write.
 *
 * @example
 * await updateCommentVisibilityCore('card-1', false)
 */
export async function updateCommentVisibilityCore(
  repoCardId: string,
  showComment: boolean | null,
): Promise<void> {
  const supabase = await createClient()

  validateCommentVisibility(showComment)

  const { repository, ownerId } = await readCardRepository(supabase, repoCardId)

  const { error } = await writeRepositoryMemory(supabase, ownerId, repository, {
    show_comment: showComment,
  })

  if (error) {
    reportDatabaseRefusal('Failed to update comment visibility', error)
  }
}

/**
 * Delete the comment of the repository a RepoCard holds.
 *
 * Clears the comment text and resets color to default.
 * Does NOT delete the projectinfo row (preserves note, links).
 *
 * @param repoCardId - The RepoCard ID
 * @throws "Card not found" or "Failed to read the card" from the card read;
 *   "Failed to delete comment" when the database refused the write.
 *
 * @example
 * await deleteCommentCore('card-1')
 */
export async function deleteCommentCore(repoCardId: string): Promise<void> {
  const supabase = await createClient()

  const { repository, ownerId } = await readCardRepository(supabase, repoCardId)

  const cleared = {
    comment: null,
    comment_color: DEFAULT_COMMENT_COLOR,
  }
  const githubRepoId = repository.github_repo_id
  // The note the card shows is the row with this id, which may still spell
  // the name from before a rename
  if (typeof githubRepoId === 'number') {
    const found = await findMemoryIdByGitHubRepoId(
      supabase,
      ownerId,
      githubRepoId,
    )
    if (found.error) {
      reportDatabaseRefusal('Failed to delete comment', found.error)
    }
    if (found.id) {
      const { error } = await supabase
        .from('projectinfo')
        .update(cleared)
        .eq('id', found.id)
        .eq('user_id', ownerId)
      if (error) {
        reportDatabaseRefusal('Failed to delete comment', error)
      }
      return
    }

    // Do not clear a comment that belongs to a different repository's id
    const byName = await findMemoryByRepoKey(supabase, ownerId, repository)
    if (byName.error) {
      reportDatabaseRefusal('Failed to delete comment', byName.error)
    }
    if (memoryBelongsToAnotherRepository(byName.githubRepoId, githubRepoId)) {
      return
    }
  }

  // The key is the same for every user holding the repository: the owner
  // filter keeps the update to this user's row whatever row level security
  // does. A repository with nothing saved matches no row and nothing changes
  const { error } = await supabase
    .from('projectinfo')
    .update(cleared)
    .eq('user_id', ownerId)
    .eq(
      'repo_key',
      toRepoIdentifier(repository.repo_owner, repository.repo_name),
    )

  if (error) {
    reportDatabaseRefusal('Failed to delete comment', error)
  }
}
