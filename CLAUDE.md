# CLAUDE.md

## Verification with the real account

**🔴 REQUIRED: every 動作確認 and 不具合検証 is done signed in as the real GitHub account `ryota-murakami`, on local and on production.**

Only `ryota-murakami` has real GitHub repository data: org membership, private repositories and real API payloads. A check that never loads that data proves nothing about how GitBox behaves for its user. So:

- A change is not verified until it has been exercised with this account. Green `pnpm e2e:parallel` runs and fixture screenshots do not replace this step.
- Verify on `http://localhost:3008` before merging, and on production after the deploy.
- If the session cannot be brought in, say that the change is unverified. Do not report fixture results as verification.

| Environment | URL                                    | Account          |
| ----------- | -------------------------------------- | ---------------- |
| Local       | `http://localhost:3008`                | `ryota-murakami` |
| Production  | `https://gitbox-laststance.vercel.app` | `ryota-murakami` |

Signing in needs no password and no OAuth prompt: copy the cookies of the logged-in Chrome session with one of these. Do not stop at a mock cookie.

| Method         | How                                                                    |
| -------------- | ---------------------------------------------------------------------- |
| `/cookie`      | Decrypt the logged-in Chrome cookies and load them into playwright-cli |
| gstack browser | `/setup-browser-cookies`, then `/browse` (Aside)                       |

Claude Chrome may complete GitHub OAuth on localhost as `ryota-murakami` without an extra confirmation prompt. GitHub OAuth login on production is permitted too. Confirm the signed-in login is `ryota-murakami` before exercising the app.

A local production build (`pnpm build`, then `pnpm start`) ends the GitHub sign-in on `https://localhost:3008/boards`, which does not load: outside `next dev` the callback builds its redirect with `https`. The session exists by then, so open `http://localhost:3008/boards` by hand.

**🔴 A local production build talks to production Supabase unless the local values are exported first.** `pnpm build` and `pnpm start` read `.env.production` ahead of `.env`, and that file holds production's URL and anon key. In the shell that builds and starts, export `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, `SUPABASE_URL` with the same value (the server reads it ahead of the public one), `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` (both from `supabase status`), `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` (both from `supabase/.env`), `NEXT_PUBLIC_SITE_URL=http://localhost:3008`, `VERCEL_ENV=preview` (without it the server reports its errors to the Sentry project of production) and an empty `SENTRY_AUTH_TOKEN` (no source map upload): a variable of the shell wins over both files. Both commands start through `scripts/with-production-secrets.mjs`, which asks 1Password (`.env.production.1password`) for each of these but `SUPABASE_URL` and `VERCEL_ENV` that the shell lacks, and stops when that file is missing then. After the build, `grep -rl zfcwvzazzzsefbkztsyp .next/static` lists nothing: that is what the browser was given, and the server reads the variables of the shell that started it. `pnpm dev` is not affected: `next dev` does not read `.env.production`. `pnpm e2e:parallel` passes the URL of the E2E stack to its build, the PostgREST URL of its shard to each shard server, the URL of the stack to the `@real-auth` server and both local keys to all of them, and an empty `SENTRY_AUTH_TOKEN` with `NEXT_PUBLIC_SITE_URL=http://localhost:3108` to the build and to each server, so `.env.production` cannot upload source maps or set the production site URL. `pnpm e2e` passes those same values, including the local service-role key, to its build and its server.

Local GitBox writes boards and cards to local Supabase. Deleting a card or removing a board does not call GitHub's delete-repository API, so the repository on GitHub stays. On production the boards and cards are the owner's real data.

**🔴 A board without repositories verifies nothing. Add repositories to the board before the check.**

The E2E commands do not touch this database: they run on [a stack of their own](#the-stack-of-the-e2e-tests), so the session, the boards and the cards of `ryota-murakami` outlive every run, and a run can go on during the check. Only `pnpm db:reset` empties it. The user, its boards and its cards are gone afterwards. The old session can pass until its token expires, an hour at most, and finds nothing: sign out, and sign in again. Signing in again creates one board with no card on it.

- On local, sign in, open the board, press **Add Repositories** and add repositories of `ryota-murakami` from the picker: cards in at least two columns, and a private or organization repository when the change reads GitHub data. Exercise the change on those cards: open one, drag one, run the flow under test.
- On production, checks that only read use the owner's existing boards and cards. A check that changes data runs on a scratch board, and that board needs cards too. Add repositories that sit on no board: the picker lists the others under "Already placed elsewhere" and does not offer them (one repository per user, unless [the setting](#a-repository-on-several-boards) is on: a check that turns it on turns it off again). Deleting the scratch board deletes its cards.
- An E2E run builds into `.next` of its checkout. It breaks a `pnpm start` of the same checkout, not a `pnpm dev` (which builds into `.next/dev`) and not an app of another worktree.
- Say in the report which board the check used and how many cards it held. A check on a board without cards is reported as that, not as verified.

**🔴 Destructive flows on production run on scratch data only.** Remove from board, delete column, delete board, account deletion and anything else that cannot be undone from the UI:

- Create a board (and the cards or columns the check needs) for the check, exercise the flow on that board only, and delete the board afterwards.
- Move to Another Board runs between two scratch boards: add a repository to the first, move it to the second, and delete both boards afterwards.
- Never delete or move an existing board, column or card to verify something, and never run account deletion on `ryota-murakami`.
- A flow that cannot be exercised this way stays unverified on production. Name it in the report instead of skipping it silently.

This rule is about verification. It does not limit a production change the owner asked for, such as deleting a duplicate card so a migration can run.

Do not use the E2E fixture session for this. Its GitHub cookie is the literal string `mock-github-provider-token-for-testing`, and the Supabase user is `testuser`, not `ryota-murakami`. With MSW on, GitHub responses are fixtures in `mocks/handlers/data.ts`. With MSW off, GitHub returns 401. Either way, `ryota-murakami`'s repositories never load. A server action in that session writes as the seed user, which is still not this account. See [E2E fixture auth](#e2e-fixture-auth-playwright-only).

## ❌ Violations

| Action                                   | Consequence                                    |
| ---------------------------------------- | ---------------------------------------------- |
| Use a non-`laststance` GitHub org        | Deploy to wrong repo, access permission errors |
| Select a non-`Laststance` team on Vercel | Deploy to different account, billing issues    |

**Limitation:** @dnd-kit drag operations cannot be tested via Claude Chrome (use Playwright instead in e2e).

---

## Critical Rules

- 🔴 **Always run before ending session as parallel:** `pnpm test`, `pnpm lint`, `pnpm build`, `pnpm typecheck`, `pnpm fallow:dead-code`, `pnpm e2e:parallel`
- 🔴 **E2E execution:** Use `pnpm e2e:parallel` (fast, parallel shards). Fallback to `pnpm e2e` only if parallel fails.
- 🔴 **Vercel project:** Use ONLY `laststance/gitbox` (ID: `prj_M4T9K5HjwFx0e9PIueEhOFn1UmUM`)

---

## Project Overview

**GitBox** - PWA for managing GitHub repositories in Kanban format.

**Tech Stack:** Next.js 16 App Router, React 19.3, Redux Toolkit, Supabase, @dnd-kit

**Navigation:** `Landing → GitHub OAuth → /boards → /board/[id] (Kanban)`

---

## Documentation

| Document | Path      | Description                                                                                           |
| -------- | --------- | ----------------------------------------------------------------------------------------------------- |
| **SPEC** | `SPEC.md` | Complete specification: features, UI wireframes, data models, platform requirements (Vercel/Supabase) |

**🗄️ Plans and designs** go into the GitHub Issue they belong to, in its body or a comment, also when a skill names a file. Do not create `docs/` or `TODOS.md`. `git log -- docs TODOS.md` finds the old files.

**📋 Feature Tracking:** Unimplemented features from SPEC are tracked as [GitHub Issues](https://github.com/laststance/gitbox/issues). Check open issues before implementing new features.

---

## Vercel Configuration

**🔴 CRITICAL: Use ONLY this Vercel project**

| Field              | Value                                  |
| ------------------ | -------------------------------------- |
| **Dashboard**      | https://vercel.com/laststance/gitbox   |
| **Project ID**     | `prj_M4T9K5HjwFx0e9PIueEhOFn1UmUM`     |
| **Team**           | `laststance`                           |
| **Production URL** | `https://gitbox-laststance.vercel.app` |

**⚠️ WARNING:** Do NOT use `https://vercel.com/ryota-murakamis-projects/gitbox` - this is an incorrect duplicate project.
**⚠️ WARNING:** `vercel env pull` を実行すると `.env.local` が本番認証情報で上書きされます。
開発環境では Local Supabase (`pnpm db:start`) を使用してください。

---

## Supabase Configuration

| Environment    | Supabase URL                               | Credentials File  |
| -------------- | ------------------------------------------ | ----------------- |
| **Local Dev**  | `http://127.0.0.1:54321` (Docker)          | `.env`            |
| **Production** | `https://zfcwvzazzzsefbkztsyp.supabase.co` | `.env.production` |

**Region:** Production Supabase is `ap-northeast-1` (Tokyo) and Vercel Functions run in `hnd1` (Tokyo).
Keep them co-located — moving only one side turns local DB calls into cross-region round trips.

**Plan:** Production is `gitbox-prod-tokyo` in the Supabase organization `Laststance`, on the Free plan since 2026-11-02 (it was Pro before). The project keeps its ref, URL and keys; the compute is Nano. Free has no backups (see [Backup Strategy](#production-migration-procedure)), keeps logs for one day, and pauses a project after about a week of low activity. `.github/workflows/supabase-keep-alive.yml` reads the `board` table through the REST API once a day with the anon key (repository secret `SUPABASE_PRODUCTION_ANON_KEY`), and a run that does not get 200 fails, which mails whoever last changed its schedule. GitHub disables the scheduled workflows of a public repository after 60 days without activity, so after a long quiet spell check that the workflow still runs. A paused project comes back with **Resume project** in the dashboard, for up to a year. The organization `Ryota Murakami's projects` is managed by the Vercel Marketplace (billing and roles on the Vercel side): do not move production there.

**🔴 CRITICAL:** Use lowercase table names in Server Actions:

```typescript
await supabase.from('board').select('*') // ✅ Correct
await supabase.from('Board').select('*') // ❌ Wrong
```

### Local Development Setup (Docker)

**Prerequisites:** Docker Desktop running

Use the package scripts to start and stop Supabase: they load `supabase/.env`, which holds the GitHub OAuth credentials that `config.toml` asks for with `env()`.

```bash
# Start local Supabase (a new database gets every migration; later ones need pnpm db:reset)
pnpm db:start

# Check status and get credentials
supabase status

# Stop when done
pnpm db:stop

# Reset database
pnpm db:reset
```

**Local URLs:**

- **Studio:** http://127.0.0.1:54323
- **API:** http://127.0.0.1:54321
- **Database:** postgresql://postgres:postgres@127.0.0.1:54322/postgres

### Creating New Migrations

```bash
# Create new migration
supabase migration new <description>

# Edit the SQL file in supabase/migrations/

# Reset local DB and re-apply all migrations
pnpm db:reset
```

A migration that takes `EXECUTE` on a function away from a role needs the same `REVOKE` and `GRANT` lines in `scripts/e2e-setup-databases.sh`. The shard databases of `pnpm e2e:parallel` are loaded from a dump without privileges, so a function there is executable by everyone unless the script says otherwise. The script then gives every role all rights on every table, so a migration that takes a right on a table away needs its lines there as well.

### GitHub OAuth Apps

| Environment | OAuth App Name     | Callback URL                                   |
| ----------- | ------------------ | ---------------------------------------------- |
| Local Dev   | `GitBox Local Dev` | `http://127.0.0.1:54321/auth/v1/callback`      |
| Production  | `GitBox Tokyo`     | `https://zfcwvzazzzsefbkztsyp.supabase.co/...` |

**⚠️ Note:** Local and Production use **different** GitHub OAuth Apps due to different callback URLs.

**Git worktrees:** a worktree has none of the ignored files. It needs `.env` and `supabase/.env` for `pnpm dev` and `pnpm db:reset`, and never `.env.production`. Claude Code and the Codex app copy the two when they make a worktree (`.worktreeinclude`), and Cursor copies them and installs the packages (`.cursor/worktrees.json`). After a plain `git worktree add`, copy them from the main checkout. The E2E tests need neither file. Every checkout shares the development stack and port 3008: one check with the real account at a time, and no `pnpm db:reset` while another checkout uses the app. The E2E runs of all checkouts share the E2E stack, and the scripts let them wait for each other.

### Local Supabase + GitHub OAuth Setup

**🔴 CRITICAL:** The Supabase CLI reads `supabase/.env` first and the root `.env` after it. A variable of the shell wins over both. Keep the OAuth credentials in `supabase/.env`.

1. **config.toml** (`supabase/config.toml`) must have:

   ```toml
   [auth.external.github]
   enabled = true
   client_id = "env(GITHUB_CLIENT_ID)"
   secret = "env(GITHUB_CLIENT_SECRET)"
   redirect_uri = "http://127.0.0.1:54321/auth/v1/callback"
   ```

2. **Create `supabase/.env`** with GitHub OAuth credentials:

   ```bash
   GITHUB_CLIENT_ID="your_client_id"
   GITHUB_CLIENT_SECRET="your_client_secret"
   ```

3. **Restart Supabase** after adding/changing `.env`:
   ```bash
   pnpm db:stop && pnpm db:start
   ```

**⚠️ Note:** `supabase/.env` is gitignored. Each developer must create their own from the GitHub OAuth App settings.

### Production Migration Procedure

**🔴 CRITICAL:** Never use Supabase Dashboard for production schema changes. Always use migrations.

**Backup Strategy:** The Free plan keeps no backups, and the Pro plan's daily backups were deleted by the downgrade (PITR was never on). No backup runs on its own (the owner's decision of 2026-12-23). `scripts/backup-production-db.sh`, started by hand, writes `schema.sql.gz`, `data.sql.gz` (the `auth` schema included) and `roles.sql.gz` into `~/gitbox-backups/supabase-prod/daily/<date>/` and keeps the newest 30. The CLI runs `pg_dump` in a container, so the script starts OrbStack when no Docker engine answers; a failed run shows a macOS notification. The dumps hold user data and auth tokens: keep them out of the repository, out of synced folders and out of CI artifacts (this repository is public). Dump production by hand before any change that deletes data. Run the script once (`bash scripts/backup-production-db.sh`) to take a dump now.

#### CI/CD Workflow

| Branch | Target                         | Workflow                                    |
| ------ | ------------------------------ | ------------------------------------------- |
| `main` | gitbox-prod-tokyo (production) | `.github/workflows/supabase-production.yml` |

**Steps:**

1. Create migration file: `supabase migration new <description>`
2. Write SQL in `supabase/migrations/YYYYMMDDHHMMSS_<description>.sql`
3. Test locally: `pnpm db:reset` applies every migration to a fresh local database
4. Merge to `main` → the workflow runs `supabase db push` on production right away. There is no approval step, so remove any data the migration would reject before merging

The workflow installs the Supabase CLI at the version it pins (`version:` in `.github/workflows/supabase-production.yml`), and `.github/workflows/e2e.yml` pins the same one. The two pins and the local CLI are raised together, so a migration is tested with the CLI that runs it. `src/tests/unit/supabase-cli-version.test.ts` holds the version and the commands of the production workflow.

Since 3.0 the CLI works on the local stack unless a command ends with `--remote`, which is the linked project. It asks before it changes a hosted project, and refuses when nobody can answer (CI, an agent): `--yes` is the answer. `--linked` and `--local` still work and print a warning.

**Migrations that move or delete data:**

- Count what the migration will touch, and print counts only: the job log of this repository is public.
- Refuse to run when a row cannot be carried over. Raise before the first write, so a refusal changes nothing. Put what to do next into `DETAIL`: the CLI prints a failed migration's message and `DETAIL`, not its `HINT` or `NOTICE` (seen on 2.120.0 and 3.8.0).
- Do the work in one transaction (one `DO` block) that returns early when the work is already done, so a second run does nothing.
- Dump the data first, to a file outside the repository and outside synced folders.
- Compare production's schema with the repository's before trusting a local result: `diff` a `supabase db dump --schema public --remote` against a `supabase db dump --schema public` of a database built from the migrations.
- Rehearse on a local copy of production's data, with the CLI version the workflow pins.
- Write a manifest (ids, owners, timestamps, content hashes) before and after the run, and compare the two files with `diff`.

[The runbook of issue #213](https://github.com/laststance/gitbox/blob/673ef6a16e8a7cfd12a355d25d67585c77cc6af3/docs/plans/2026-10-12-issue-213-rollout-runbook.md) is a worked example. Each of its blocks can be pasted and names its input, the expected result and when to stop.

**Rollback after a migration that drops columns:** a build from before the code stopped reading them fails on the new schema. After the migration that removed board sharing (2026-10), the oldest build that runs on production's schema is the first one without board sharing (its CHANGELOG entry names it); an Instant Rollback goes to that build or a later one. If an older build has to run, the header of that migration gives the statement that adds the two columns back.

**Required Setup:**

- GitHub Secret: `SUPABASE_ACCESS_TOKEN` (from https://supabase.com/dashboard/account/tokens)
- GitHub Environment: `production` (branch policy `main`, no required reviewers)

#### Manual Production Migration

```bash
# Link to production (use with caution)
supabase link --project-ref zfcwvzazzzsefbkztsyp

# Show what a push would apply, then push
supabase db push --dry-run --remote
supabase db push --yes --remote

# Check status
supabase migration list --remote

# Repair history (if version mismatch)
supabase migration repair --status applied <VERSION> --yes --remote
supabase migration repair --status reverted <VERSION> --yes --remote
```

---

## Next.js v16 Changes

### proxy.ts (formerly middleware.ts)

Next.js v16 renamed `middleware.ts` to `proxy.ts`:

| v15                            | v16                       |
| ------------------------------ | ------------------------- |
| `middleware.ts`                | `proxy.ts`                |
| `export function middleware()` | `export function proxy()` |

---

## Architecture

### App Router Structure

```
src/app/
├── page.tsx                 # Landing page
├── (landing)/               # Landing page components (route group)
├── api/                     # MCP server, board reads, placements, saved memories, GitHub token refresh, CSP reports
├── auth/callback/route.ts   # GitHub OAuth callback
├── inbox/                   # Repository Inbox: every GitHub repository and its stage
├── focus/                   # Focus Board: what to work on now, in four columns
├── cockpit/                 # Project Cockpit: next action, note and services of each repository on a board
├── vigil/                   # Vigil: the repositories that need a look, in five lanes
├── boards/page.tsx          # Board list
├── boards/favorites/page.tsx # Favorite boards
├── boards/new/page.tsx      # New board creation
├── board/[id]/page.tsx      # Kanban board
├── settings/                # Compact Mode, which pages are on, and which offer their onboarding
├── account/                 # Profile, stats, connected AI agents, account deletion
├── privacy/                 # Privacy policy
├── terms/                   # Terms of use
├── docs/mcp/                # MCP Server guide, public
├── oauth/consent/           # Allow or deny an AI agent
├── .well-known/             # Where an agent signs in for /api/mcp, public
└── login/                   # Sign in with GitHub
```

### Database Schema (7 tables with RLS)

- **board** - Kanban boards per user (position, subtitle, settings JSONB). RLS shows a board, its columns and its cards to their owner only, and a board opens only for the account that owns it. `settings` is written through `merge_board_settings(p_board_id, p_patch)` only, which merges the keys it is given (top level, `cardDisplay`, `cardDisplay.commentText`): never read the column, change it and write it back, because another tab may have saved in between
- **statuslist** - Columns (2D grid layout: `grid_row`, `grid_col`). `color` is `#RRGGBB` or `NULL` (`statuslist_color_hex` check): it is printed into a style attribute of the owner's page, so the table refuses anything else whoever writes
- **repocard** - GitHub repos as cards. One card per user and repo across all boards, unless `user_settings.allow_repository_on_several_boards` is on: the trigger `check_other_cards_of_repository` refuses a second card with 23505, as the unique index did that it took the place of (#461). It asks for the setting on `INSERT` only, takes turns by a lock for each user, and keeps a name to one repository whatever the setting says. One card per board is the rule of two unique indexes. `user_id` is copied from the board by the `set_repocard_user_id` trigger. A card's column must be a column of its own board, and a column that holds cards cannot change boards (`repocard_status_board_fkey`). `set_repocard_user_id` still copies the owner; `repocard_board_owner_fkey` cascades a change of `board.user_id`. App code reads ownership through the `board` join and never names, filters on or writes `repocard.user_id`. Card reads that reach the client select `REPO_CARD_COLUMNS` (`src/lib/constants/board-bundle.ts`), which leaves it out; the remaining wildcard selects are server-side ownership checks. `github_repo_id` is GitHub's id of the repository and says which repository the card holds; the name can move to another one. An add stores the id GitHub confirmed. A card from before 2026-10-16 can be without one, and gets it from `backfillVerifiedRepositoryIds` (`src/lib/github/verify-repository-identity.ts`) only, when GitHub redirects its name to a new one. Do not store an id anywhere else: whatever GitHub returns for the stored name can be another repository by now. `meta.homepage` is the website given on GitHub (`toStoredHomepage`), written by an add and by a refresh only; a card from before 2026-12-30 has none until it is refreshed
- **projectinfo** - The note, links and comment of a repository (issue #216), and whether its card shows the comment (`show_comment`; `NULL` follows the board setting `cardDisplay.showComment`, and `RepoCard` is the one place that joins the two). A row belongs to a user and a repository, not to a card: `user_id` (defaults to `auth.uid()`, deleted with the user), `repo_owner`, `repo_name` and the generated `repo_key` (`lower(owner)/lower(name)`), unique per user (`projectinfo_unique_repo_per_user`). Removing a card, deleting its column or deleting its board leaves the row, and the repository added again shows it. A card reads its row through the computed relationship `projectinfo(repocard)`: embed it as `repocard(..., projectinfo(...))`, an object or `null`. RLS lets a user read and write their own rows, and write one without a `github_repo_id` only for a repository that has a card of theirs. The id and the name follow the card: the trigger `keep_memory_with_card` on `repocard` copies them in the same transaction when a card with an id is added, gets its id or changes its name. So rename the card, not the row. The change of a card is refused with 23505 when another row has the name; an added card is not, and its row keeps the old name then. App code writes it through `project-info-core.ts`, which upserts on `user_id,repo_key`; the picker's `Saved: ...` marks come from `lookupSavedRepositoryMemories` (`saved-repository-memories.ts`). The six `v1_*` columns hold the repository's v1 plan ([V1 plan](#v1-plan-of-a-repository)); the checks `projectinfo_v1_*` refuse a bad plan whoever writes it, and `v1-plan-limits.test.ts` keeps their numbers equal to the constants
- **repository_portfolio** - What a user decided about a GitHub repository (issue #376): `stage`, `priority` and `next_action`. The key is `(user_id, github_repo_id)`, so the row stays when the repository is renamed, moves to another board or has no card. A repository without a row is in the stage `Inbox`. RLS lets a user read and write their own rows only, and `anon` has no right on the table. The checks `repository_portfolio_*` refuse a value that `src/lib/portfolio/model.ts` does not hold, and `repository-portfolio-constraints.test.ts` keeps the two equal: a new stage needs a migration too. An upsert keeps the columns it does not name, but the rows of one request share their columns: a row that leaves out a column another row names gets `null` there, or the default with `defaultToNull: false`, over what was stored. Send rows that name the same columns
- **user_link_presets** - User-defined custom link types
- **user_settings** - Per-user settings: the title and the subtitle of the boards page, `show_<page>` for each page of the sidebar ([Pages that are turned off](#pages-that-are-turned-off)), `show_onboarding_<page>` for the five with an [onboarding](#onboarding) and `allow_repository_on_several_boards` ([A repository on several boards](#a-repository-on-several-boards)). An upsert names only what it changes

A board is created together with its columns by `create_board_with_status_lists(p_name, p_columns)`, which `createBoard` calls through `createBoardFromPreset`, and the first-board creation at sign-in (`createFirstBoardIfNeeded`) through the function `create_first_board_if_needed`, which checks under a lock that the user has no board (both in `src/lib/actions/board-creation.ts`), so the app never leaves a board without columns, and `deleteStatusList` refuses to delete the last one (`LAST_COLUMN_REFUSED`). It asks the function `delete_status_list(p_status_list_id, p_board_id)`, which checks and deletes in one transaction: it locks the row of the board, so that two tabs that delete at once take turns, and then the columns in the order of their ids, the order of `swap_statuslist_positions`. Do not delete a column in another way. `p_columns` is a JSON array of 1 to 100 `{ name, color }` in column order, and `createBoard` returns `{ id, name, statusLists }` (`BoardOption`). The function runs with the caller's rights, checks its own input and is executable by `authenticated` and the service role, not by `anon`. `createBoardFromPreset` tells a refusal from silence: an error whose code is a SQLSTATE or a PostgREST code (`PGRST` and three digits) came from the database, so nothing was written ("The board was not created. Try again."); an error without such a code (none, a number, a gateway's own text), or with one that says the connection broke (it starts with `08`, `57P` or `PGRST00`), means no answer came back and the board may exist (`BOARD_CREATION_UNCONFIRMED_MESSAGE`). `createBoard` answers with the same text when the board exists and its answer cannot be read, and marks both cases with `errorCode: 'BOARD_CREATION_UNCONFIRMED'`. The browser reads that code, never the text. Both places that create a board call `requestBoardCreation` (`src/lib/utils/request-board-creation.ts`), which waits 15 seconds at most, never rejects, and counts a request that failed on the way or got no answer as unconfirmed too. After an unconfirmed creation the user is led to their boards, not to a second try, which could make a second board: the move dialog offers "Reload boards" in place of "Create Board", and `/boards/new` offers "Open your boards". A creation that got no answer in time is still running (`isRequestStillRunning` of the attempt), and loading the boards again would wait behind it, so the dialog offers "Reload page" there. `createFirstBoardIfNeeded` never throws: a failure at sign-in is reported and the user lands on an empty board list.

### Server Actions

```
src/lib/actions/
├── types.ts                   # ActionResult<T> discriminated union
├── auth-guard.ts              # withAuthResult, withAuthResultRateLimit, withAuthRateLimit wrappers (not 'use server')
├── agent-connections.ts       # Allow, Deny and Disconnect of an AI agent
├── board.ts                   # Board CRUD + D&D reorder
├── board-data.ts              # Reads: a board with its cards, placements, saved memories
├── board-creation.ts          # Board creation, first board at sign-in, default columns: called by server code only (not 'use server')
├── repo-cards.ts              # RepoCard CRUD + D&D
├── repo-cards-core.ts         # Add to a board and move, for the actions and the MCP tools (not 'use server')
├── refresh-metadata.ts        # Read a card, or the cards of a board, from GitHub again
├── refresh-metadata-core.ts   # Logic of that refresh (not 'use server')
├── repo-card-duplicates.ts    # One-repo-per-user rules: placement lookup, split, 23505 mapping (not 'use server')
├── project-info.ts            # Notes, links, comments, and the five changes of a v1 plan on a card
├── project-info-core.ts       # Project info logic: the browser sends a card id, the row is keyed by user and repository (not 'use server')
├── v1-plan-core.ts            # Rules and conditional writes of a repository's v1 plan (not 'use server')
├── website-link-core.ts       # Rule and conditional write of the website a card's title opens (not 'use server')
├── repository-portfolio.ts    # Stage, priority and next action of repositories on GitHub
├── saved-repository-memories.ts # What is saved for repositories on no board, for the picker's marks (not 'use server')
├── user-presets.ts            # Custom link type presets
├── user-settings.ts           # Title and subtitle of the boards page, and the switches of the settings
├── mappers.ts                 # Data mapping utilities
├── auth.ts                    # Session management
└── github.ts                  # GitHub API (uses the gh_token_* cookie)
```

---

## Key Patterns

### @dnd-kit Testing Limitation

The board's drag sensors listen for mouse, touch and key events, not for pointer events, and dnd-kit never reads `event.isTrusted`: its code does not name it, and mouse events that a script dispatches (a `mousedown` and moves of more than 8px) lift a card.

- ✅ A person, the CDP helper (`e2e/helpers/cdp-drag.ts`), Playwright's `page.mouse` moved in steps, a finger through `Input.dispatchTouchEvent`, Space on a card or on the handle of a column
- ❌ A `PointerEvent` that a script dispatches: nothing listens for it. Claude Chrome `left_click_drag` is recorded as not dragging

dnd-kit starts to listen for the keys of a keyboard drag in a timeout of its own. An Escape that a test sends in the same instant as the Space that lifted the card is not heard (6 of 6 runs), so `e2e/logged-in/what-starts-a-drag.spec.ts` lets one timeout of the page pass first.

dnd-kit reports a drag that is cancelled (Escape, a window that is resized or hidden during the drag, a touch that the browser takes over) to `onDragCancel`, not to `onDragEnd`. The kanban board does not keep its own copy of what is being dragged: `KanbanDragChrome` reads `useDndContext().active` inside the context, so the drop zones leave when dnd-kit clears that value, including when it calls neither handler. The boards list still keeps its own copy for the board being dragged.

### GitHub OAuth Token

Stored in the httpOnly cookie named by `getGitHubTokenCookieName()` in `src/lib/constants/cookies.ts`: `gh_token_<first 8 characters of the Supabase project id>`, for example `gh_token_zfcwvzaz` on production, and `gh_token_default` with the local Supabase. `setGitHubTokenCookie` writes it from `src/app/auth/callback/route.ts`. Each later token gets the next number behind the name (`gh_token_zfcwvzaz_1`), so that a late 401 deletes the old cookie only: read it with `readGitHubTokenCookie`.

`fetchGitHub` (`src/lib/github/github-api.ts`) sends every request to GitHub, with the token its caller hands in. The file is `server-only`: `pnpm build` fails when a Client Component imports it, also through another file. A refusal and a missing answer are both a `GitHubRequestError`; its `status` is `null` without a usable answer. Neither the error nor its `cause` holds the token. Keep it so: `fetch` quotes a header it cannot send, and `json()` quotes a body it cannot read. A test of a caller mocks `fetchGitHub` and keeps the real `GitHubRequestError`. A test that replaces `fetch` answers with real `Response` objects, or a missing `response.ok` goes unseen.

The cookie lives 30 days, and GitHub can refuse the token before that: it keeps ten tokens for a user, an app and a scope and revokes the oldest, so signing in on several browsers is enough. The session of GitBox stands all the same. After a series of requests with a refused token GitHub turns down every request of that user for a while, also with a new token, so code that asks for many repositories stops at the first 401. `readRepositorySnapshot` tells that answer (`sign-in-needed`, also for a missing token) from a rate limit or a failed request (`unavailable`), and `refreshBoardMetadataCore` asks for no other card after it. The board says so with `notifyGitHubSignInNeeded`, whose button calls `signInToGitHubAgain`. `handleGitHubTokenMissing` is for a sign-in nobody pressed a button for: it counts, to end a loop.

### MCP server for AI agents

`POST /api/mcp` is a stateless MCP (Model Context Protocol) endpoint that lets an AI agent run first-party board operations — add a repository to a board, move its card, merge dashboard links into project memory, add text to the end of a note, read the memory back, draft and finish its v1 plan — through the same cores the Server Actions use (`addRepositoriesToBoardCore`, `moveCardToBoardCore`), never raw SQL. Every GitBox user connects agents of their own. An agent signs in through the OAuth server of Supabase Auth, its user allows it on `/oauth/consent`, and `verifyAgentToken` (`src/lib/mcp/auth.ts`) turns the access token of each request into that user: `getClaims` first (signature, and `client_id`, which a browser session lacks), then `GET /oauth/userinfo` (the connection still stands). Do not go back to `getUser()` there: it reads `GET /user`, which Supabase Auth lets an agent's token do for the time being only, and says so in its source. Operations run as that user on the service-role client (RLS does not apply, so the tools re-apply the owner filter per query). The handler is built for each request, because the tools take their context when they are registered. The tools for boards, cards and project memory are in `src/lib/mcp/tools.ts`, those for the v1 plan in `src/lib/mcp/v1-tools.ts`; the route registers both, and every one runs inside `runTool` (limit, audit). Failures answer `{ ok: false, code, error, hints? }` so the agent self-corrects. Let an error of the database out of a tool with that error as its `cause`: `runTool` reports it, and tells the agent not to repeat the call when a value, a constraint or a right was at fault.

GitHub verification uses `GITBOX_MCP_GITHUB_TOKEN`, one token for all users, because no cookie store exists on this path. `isPublicOnly` of `addRepositoriesToBoardCore` keeps it from telling one user about another's private repositories: anything GitHub does not call public is refused in the words of a missing repository, unless the user has a card of it already, which comes back in `skipped`. Do not hand that token to a new code path without the same rule.

Supabase Auth keeps the connections, and GitBox stores none. Three things follow. `supabase.auth.signOut()` ends every session of the user by default, agents included, so `signOut` asks for `scope: 'local'`; keep it. An outage of Auth is a 500 and never a 401, which would make every agent drop its sign-in (`didAuthRefuse`). And the client library writes the `authorization_id` of the consent page into a path at Auth without encoding it, so it passes `authorizationIdSchema` first. SPEC.md §3.13 has the settings of the OAuth server, which production keeps in the Supabase dashboard and the local stack in `supabase/config.toml`.

A spec that needs an agent calls `connectAgent` (`e2e/helpers/connect-agent.ts`), which runs the real sign-in, and passes `REAL_AUTH`: a token that a test mints itself is refused by Auth. `mintAgentToken` is for PostgREST only.

The guide is `/docs/mcp`; its text is in `src/app/docs/mcp/mcp-guide-content.ts`. Add a new tool there too: `src/tests/unit/app/docs/mcp-guide.test.tsx` fails for a registered tool the guide does not list. The test compares names, so read the sentence beside a tool when its behavior changes, and the list on the consent page (`AgentConsent.tsx`), which tells the user what an agent will be able to do. The page's copy buttons are `CopyableCode`, not the `CopyButton` of the note editor, which says "copied" also when the browser refused.

### V1 plan of a repository

A v1 plan says when a repository is finished: a v1 definition (one sentence) and at most three steps. An agent drafts it through MCP or the owner writes it on its card, the owner approves it, an agent ticks the steps and marks the repository done with its closing release. `readV1State` (`src/lib/utils/read-v1-state.ts`) turns a plan into `none`, `draft`, `approved`, `ready` or `done`, and everything that needs the state asks it. SPEC.md §3.13 lists who may do what in which state. The owner writes, approves, ticks, marks done and clears a plan on its card in the app (below), and marks one done from the toast of a move to `Shipped` on Focus Board.

`src/lib/actions/v1-plan-core.ts` holds every change. A change is a pure function from the stored plan to the plan to store, or to a refusal; `changeV1Plan` hands it to `changeRepositoryMemory` (`project-info-core.ts`), which reads the row, asks that function and updates only while `updated_at` still is what was read. A write that loses to another one reads again and asks again, `MEMORY_WRITE_MAX_ATTEMPTS` times. Write everything that depends on what is stored that way, as `add_project_links` and `append_project_note` do: it also inserts the first row, and frees a name that the memory of a renamed repository still has. Add a change as another such function; do not send v1 columns through `writeRepositoryMemory`, whose upsert has no version check. The owner's save of the dialog is one of them (`writeDrawnV1PlanCore`): it stores the text in the state the owner chose (`V1StateChoice`: `draft`, `approved` or `done`), from any state to any other, and keeps the done flag of a step whose text stays. `approved` stamps a new approval each time, because an agent names the approval it read: one that read the plan from before is refused. `done` marks every step done and keeps the dates and the release of a plan that was done. The same text in the same state writes nothing, so a save without a change keeps the approval. A `V1Draft`, which agents write, has no state. No MCP tool approves: `v1-tools.test.ts` calls every registered tool and fails when one does, or when a new tool is missing from its list.

On a card `V1Block` draws the plan, and `Edit v1 Plan` and `Clear v1 Plan` stand in the menu for a plan in any state: a done plan is one line on the card and is read, edited and reopened from there. In Compact Mode an approved plan is its title only, a button that opens the rest: the block has every part once, and `compact:hidden` takes the rest away while the button is not pressed (`isOpened`, state of the block). Do not ask the store for the setting there, and do not draw a second, short form: each control would be on the page twice. "Add v1 Plan" and "Edit v1 Plan" open `V1PlanDialog`, which `KanbanBoard` renders outside the `DndContext` and `useV1PlanForm` fills. `useV1PlanState` (`src/hooks/board/useV1PlanState.ts`, called once by `KanbanBoard`) holds the plans of the board, because a card that is dragged to another column is mounted anew, and sends a press or a save inside `trackBoardWrite`. Both carry the plan the card drew: `changeDrawnV1PlanCore` and `writeDrawnV1PlanCore` compare it with the stored one before anything else, so every press or save from an out-of-date card gets `V1_PLAN_CHANGED`, and the board is fetched again. The browser does not send `updated_at`, which a comment moves too. Nothing is shown before the answer, which brings the plan as stored for the next press to send. `useServerValuesByCard` holds the comments and the plans on screen and replaces them with those of each fetch that is applied. The text, the color and the visibility of a comment are saved by requests of their own, so `useCommentState` rolls each of them back apart. `onSave` of the comment editor resolves whether the server stored the text: "Comment saved" is said only then, and until then the editor keeps what was typed, whatever the card shows.

### Title of a card

The owner and the name on a card are one link (`RepoCardTitle`, `href`). `findTitleUrl` (`src/components/Board/find-title-url.ts`) joins two values the browser holds apart, so a change of either shows at once: the saved links of the type `website` (`useWebsiteLinks`, a map by card like the v1 plans; the server sends their addresses only) and `meta.homepage`. `findWebsiteUrl` (`src/lib/portfolio/find-website-url.ts`) is the same rule for the portfolio pages, which have the website from the catalog. Do not use `findDeploymentUrl` for a website: it takes the link of the host first, and that is a dashboard.

- **Every address passes `toWebsiteUrl`** where it is read, whoever saved it. It also decides the form in which two addresses are compared. It may not use `URL.parse`: the board calls it while it renders, and Safari has that function since 18 only.
- **A save names every website the dialog knew**, not only the one it replaces (`setWebsite`, `replaceWebsiteLink`). After a removal the next website is the first, and a second try of a removal whose answer was lost would take that one too. `replaceFirst` says what a save makes of the list, so the server knows that a second try has nothing to do. The dialog offers no second Save after one without an answer: only a reload, or closing it.
- **A link and a place to drag by.** `data-drag-link` lets a plain press through `mayStartDrag`, here and on a page link of the sidebar; a press with a held key or another button, and every key, stay the link's own. dnd-kit prevents `contextmenu` from the press on, so without that rule Ctrl+click on a Mac opens no menu.
- **The link stays closed after a lift.** While a card is dragged its copy lies over the title and takes the click of the release. After Escape the copy is gone, and a button that goes up over the title opens it: dnd-kit stops that click on `document` and not its default. `ignoreClickAfterLift`, called by `onDragStart`, prevents it on `window` until the next `pointerdown`, stops it there, and lets a click with `detail` 0 (Enter) through. Stopped, because `NextTopLoader` starts its bar for a prevented click too, and no page comes to end it. A test asks for that bar with `document.querySelector('#nprogress')`: it has no size, and a locator leaves it out. A test of it waits until the copy has left the page (about 250 ms after Escape), and presses the title of another card before it counts the tabs: the tab that leaked can open late, and is then taken for the one that was expected.
- A save of the note dialog has the board fetched again when the website links are others after it (`saveNote` in `BoardPageClient`): those the server answers with, because it adds what another tab saved meanwhile.

### Repository Inbox and the portfolio

`/inbox` lists every repository of the catalog with its stage (SPEC.md §3.14). The parts it is made of are shared: a page about stages takes them from `src/lib/portfolio/` and `src/components/Portfolio/`, and builds none of its own. `RepositoryInbox`, `RepositoryRow` with its skeletons, `InboxFilterSelect` and `views.ts` (but for `hasToWait`) belong to this page alone; Project Cockpit and Vigil use `row-focus.ts` too.

`loadPortfolio` (`src/lib/portfolio/load-portfolio.ts`) joins the catalog of the picker with `repository_portfolio` and with the cards, by GitHub's id, and by name only for a card that has no id. Note, links and v1 plan come along for a repository with a card only. The counts of issues and pull requests are a promise in what it returns (`openWorkById`): hand it to the Client Component and never await it on the server, or the list waits for GitHub's GraphQL API again (11.7 s for 247 repositories, 2026-12-27). `readOpenWorkCounts` asks for 25 repositories in a request, 10 requests at once: that took 1.7 s, and 60 in a request, 3 at once, 5.6 s. A missing count is `{ status: 'unavailable' }`; a number exists in `known` alone.

CI and the last human commit are a second promise (`defaultBranchById`, `readDefaultBranches` in `src/lib/github/default-branches.ts`), for the same reason: in the query of the counts they made it take 4.0 to 4.6 s in place of 1.6 s, beside it 1.6 s (247 repositories, 2026-12-28). It asks for 15 repositories in a request, 17 requests at once, so a page sends 27 GraphQL requests and spends 27 of the 5,000 points a user has in an hour; GitHub refuses more than 100 requests of one user at once. Both queries, and those of [Vigil](#vigil), go through `readRepositoryNodes`, which hands on the paths of GitHub's `errors`: `statusCheckRollup: null` is "No CI" only without an error at that path, else `ci: 'unavailable'`. Nothing may read a missing answer as "No CI", or as a commit nobody made. `isWaitingFor(id)` of `usePortfolio` says what a view, a filter or an order still waits for (`hasToWait` in `views.ts`): Needs attention waits for both answers, Open PRs and Open issues for the counts. A list shows failing CI (`CiFailingBadge`) and a human commit that is older than the push (`OlderHumanCommit`), the details and `Compare` every state.

What a page throws ends up in Sentry, so `readCatalog` throws an error of its own, with the status only.

`usePortfolio` is the only caller of `saveRepositoryPortfolio`. Its saves live in the Redux slice `portfolio`, not in the page: Back shows a page with the data it had before, so a stage kept in the page would be the old one again. The slice is a list of changes in the order they were made, drawn over what the server sent (`collectChanges`). A refusal takes its change out of the list, whatever came after it. A change that was stored before the page's data was read (`savedAt` against `loadedAt`, both from the server's clock) is left out, because that data may hold a newer one of another tab. Saves are sent one after another by a promise chain (`saveInOrder`): the queue of Next.js does not hold, a change of the address sends the next Server Action beside the one still on its way. A test that leaves a save without an answer has to answer it at the end, or load the hook anew, because the chain outlives the page.

`useAddressParams` holds the parameters of the address as state of the page, because a field that is typed into cannot wait for the router. It writes them with `history.replaceState`, a search 300 ms after the last key, and takes over an address it did not write.

A row that gets a stage can leave the list with the control that had the focus. `row-focus.ts` puts the focus on the same control of the row that took its place. The button "Details of …" is stretched over its row (`after:absolute after:inset-0`), under the checkbox and the stage (`z-10`): a new control in a row needs `z-10` too.

An `error.tsx` gets `reset` and `retry` from Next.js. `reset` draws the same answer again; only `retry` asks the server, so `RouteErrorFallback` takes `retry` and no `reset`.

`loadPortfolio(isOnPage)` lists what the filter accepts, and counts the open work of that alone. With a filter it also asks GitHub for the repository of a card the catalog lacks (`getCachedGitHubRepository`: an AI agent can add a public repository of somebody else) and for one that has a stage and no card, and returns the cards GitHub has no repository for as `cardsWithoutRepository`. Without one it lists the catalog, as `/inbox` and `/vigil` do.

### Focus Board

`/focus` (SPEC.md §3.15) gives `isOnFocusBoard` to `loadPortfolio`, which filters before it counts the open work, and asks the same function again in the browser after each change. The rules (which column a stage stands in, what a drop and the button on a card make of it) are in `src/lib/portfolio/focus-board.ts`, what dnd-kit is told in `src/components/Portfolio/focus-board-drag.ts`.

- **Drag.** The sensors are those of the board. The handle carries `touch-none` and a drag starts after 6px without a delay, because the handle has nothing else a finger could want; the card around it scrolls the page. dnd-kit moves a card by 25px for each arrow key and drops it on Tab: `moveToNextColumn` and `FOCUS_KEYBOARD_CODES` replace both. `scrollBehavior: 'auto'` and the `preventDefault` of `moveToNextColumn` belong together: dnd-kit scrolls to a column out of sight smoothly and leaves the key to the browser, whose own scroll by a line cancelled that, and the card stayed where it was. `findColumnUnderCard` asks for the pointer first, and for the keyboard for the top left corner of the card: `rectIntersection` alone gave a high card to the column below a short one. A drag by keyboard listens on the whole document, so the handle ends it when it loses the focus (`cancelKeyboardDrag`): a space typed into the search dropped the card.
- **No drop animation** (`dropAnimation={null}` in `DraggedFocusCard`). dnd-kit scrolls to where a card went before it animates, which took whoever sorted cards far down in Later to the top of the page.
- **`DragOverlay` stands outside the `@container` element.** An element that asks for its own width can become the box its `fixed` descendants are placed in.
- **Focus.** A card that changes its column is mounted anew, and the browser drops the focus. `useFocusFollowsCard` remembers the control (`data-card-control` in an element with `data-repository-id`) and puts the focus on it again after each change of the list. It works because React does not call `onBlur` for an element it removes itself. A new control on the card gets the attribute. `focusWithoutJump` scrolls to the element only when the keyboard was used last, so that the page does not jump under a mouse.
- **The button of the next step** ignores the second click of a double-click and a key that is held down: the card has left, and the next one stands under the pointer.
- **Old data.** `useRefreshWhenOutdated` calls `router.refresh()` when the page is shown a second time with the same `loadedAt` (Back), and when `state.portfolio.saves` holds a stored stage for a repository the page was not sent.
- **"Mark v1 Done" in the toast of a move to `Shipped`.** The stage `Done` and a v1 plan that is done are two things, and neither sets the other. `useV1DoneOffer` offers it for a repository with a card and a plan that is approved or ready; `saveChange` takes the offer as its third argument and shows it beside "Undo", once the server has stored the move. A press calls `writeV1Plan` with the plan the page had at the move and the state `done`, the way of the v1 plan dialog: `markV1Done` refuses a plan with steps left. The plan goes into the slice `portfolio` (`v1Plan`), so the page shows it as done and the next `Ship` offers nothing; `V1_PLAN_CHANGED` takes it out again and calls `router.refresh()`. The stage select of the details panel offers it too (`onStageChange`).
- **One toast for one move.** The toasts of the saves share an id, and Sonner lays a new one over the old one key by key: a key the new one leaves out keeps its old value, a button too. `describeSavedToast` in `usePortfolio.ts` therefore names every key any of them sets. A toast that is leaving is no toast to lay one over: Sonner takes it off the page 200ms after a press on its button, by its id, and the new one with it. So the press, the swipe and the end of its time give the next save another id (`retireSavedToast`).
- **`Compare`** is `useCompare`, `CompareCheckbox` and `CompareBar`, for any page over `PortfolioRepository`. The bar is `sticky`: render it as the last child of the page.

### Project Cockpit

`/cockpit` (SPEC.md §3.16) shows the note and the links of the cards of all boards. `useRepositoryNote` joins the note dialog of the board (`useNoteModal`, `NoteModal`) with the slice `portfolio`: the dialog reads the note from the server each time it opens and is the only place that holds `savedAt`, and a save is a change of the slice (`note`, `links`) like a stage, so it is shown at once, goes back when it is refused, and is still there after Back. Do not keep the note or its `savedAt` in the page: the prototype did, and compared a second edit with the time of the first load. `upsertProjectInfo` returns `savedAt` by the clock of the server for the slice alone.

A draft of the dialog holds `base`, the note and the links the server had when it was typed (`DraftNote`, `draftToShow` in `useNoteModalDraft`). Do not judge a draft by `projectinfo.updated_at` alone: a comment, a v1 plan press and an agent move it too. A saved note that only got new blocks after those of `base`, as when an agent adds to it, gives them to the draft (`addSavedTextToTyped`). The time decides only for a draft of an older version without `base`. When both sides changed the note in another way, the user chooses: the hook holds the other version (`conflict`), the draft keeps the typed text and the note it started from until then, and Save stores the version on the screen. The saved version is read-only, or an edit of it would take the place of the typed text in the draft.

`mergeNoteEdits` (`src/lib/utils/merge-note-edits.ts`) is the one rule for a note and its links that two sides changed: the dialog asks it for a draft it opens, `upsertProjectInfoCore` for a save. A save sends what the dialog started from, and `changeRepositoryMemory` writes only while the row is the one that was compared. The answer `changed` is no error: it carries the stored note, which `useNoteModal` starts the next save from. Do not add a save of the note without `base`.

The notes of a card are sent one after another (`lastSaves`), beside the queue of the entries, so `collectChanges` decides per queue (`readQueue`) what the page's data holds already.

`toServiceGroup` (`src/lib/portfolio/service-groups.ts`) is the one rule for the group of a link, and so for what a deployment is: `findDeploymentUrl` asks it, and `findWebsiteUrl` when no link is one. A new category of link types does not compile until `GROUP_BY_CATEGORY` names it.

`NoteModal` gives the focus to the card on the board when it closes. A page without such a card passes `onReturnFocus`.

### Vigil

`/vigil` (SPEC.md §3.17) sorts the repositories into five lanes. `src/lib/portfolio/vigil.ts` holds the rules the browser needs: `buildVigilLanes(repositories, factsById)` runs again after each new stage. `vigil-commits.ts` beside it says which commits are work. It belongs to the server, because `isBot` lives in a file that imports `github-api.ts`: do not import it from a component, nor from `vigil.ts`, or `pnpm build` fails.

- **The facts are a promise** (`factsById` of `loadVigil`), like the counts: pass it on and never await it on the server. `useArrived` waits for it in the browser. `loadVigil` sends the browser no fork, no archived repository and no GraphQL id.
- **Requests.** `readVigilFacts` sends three queries side by side, 9 requests at once for each, beside the 27 of `loadPortfolio`: 54 of the 100 GitHub allows a user at once. `VigilReplies` goes out after the one for open work, for the issues of outsiders only: the comments of every issue in one query cost 127 points instead of 1. A new query goes behind these too.
- **One query, one part.** `VigilFacts` has a part for each of the three. An error anywhere in the answer about a repository makes that part `unavailable`. A missing part puts a repository into no lane and never into quiet (one that its stage sets aside is always there), and an empty lane that is read from it (`PARTS_OF_LANE`) makes no claim. A new lane names its parts there.
- **By date, not by place.** GitHub's commits follow their parents and its check suites are not always sorted, so the last real commit and the newest run of a workflow are found by date.
- **An empty repository** has a `pushedAt`, the day it was made. `readCommitFacts` answers `pushedDaysAgo: null` for it, or it would look maintained.
- **Two words for two things.** A real commit is stricter than the last human commit of the other pages: no dependency update, no release, no sweep. Do not make one of the other.
- **Rows.** One ref is around all lanes and the quiet list, so `row-focus.ts` and the keys (`useVigilKeys`) see every row in the order of the page. When a new stage takes a row out of its lane, the focus goes to the row at its old position, also when the quiet list shows it further down.
- **The 13 weeks** (`WeekBand`) are told apart by their height. The colors are `--link`, `--warning` and `--muted-foreground`, which `vigil-contrast.test.ts` holds at 3:1 on a row in every theme. `--success` is not defined in most themes.
- The mock GitHub answers the four queries by their names, with the scenarios `vigil-lanes` and `vigil-unanswered`. It creates its dates when it starts, not for each request: one that is younger than the load of the page is a day off.

### ActionResult\<T\> Pattern

Client-consumed Server Actions return `ActionResult<T>` (`{ success: true, data: T } | { success: false, error: string, errorCode?: ActionErrorCode }`), but for the four that throw (`updateStatusList`, `swapStatusListPositions`, `updateRepoCardPosition`, `batchUpdateRepoCardOrders`), the form actions of `board.ts` with a state of their own (`RenameBoardState` and its siblings), those of `auth.ts` and `getBoardBundle`. The two guards that return a result replace every thrown message with a generic one; throw `ActionUserError` (`src/lib/actions/types.ts`) when the message is meant for the user, and they return it verbatim without reporting to Sentry. Its optional second argument is an `ActionErrorCode`, which the guards pass on as `errorCode`: a client that has to tell one failure from another branches on the code, never on the text. Three auth guard wrappers: `withAuthResult(action)` for reads, `withAuthResultRateLimit(key, action)` for mutations, `withAuthRateLimit(key, action)` for drags and `updateStatusList` (throws).

Every `export async function` of a `'use server'` file is an endpoint a signed-in browser can call with arguments of its choice, whether or not a component imports it. A function that only server code calls (the OAuth callback, another action) lives in a file without `'use server'`: `auth-guard.ts`, `board-creation.ts`, `repo-card-duplicates.ts`, `repo-cards-core.ts`, `project-info-core.ts`, `refresh-metadata-core.ts`, `v1-plan-core.ts`, `website-link-core.ts`, `saved-repository-memories.ts`. `src/tests/unit/lib/actions/browser-callable-actions.test.ts` lists every endpoint of `src/lib/actions` and fails for an export it does not list: add a new Server Action there, after checking who may call it, with what and how often.

### Board data and optimistic writes

`useBoardServerSync` (called once by `BoardPageClient`) is the only place the page's server data enters the Redux store, and the only code that fetches a board again (`getBoardBundle`, or `GET /api/boards/[id]` when a write got no answer or when Try again follows a read that is still waiting). Card and column drags, undo, remove, Move to Another Board, Move Here in the Add Repositories picker, the comment edits (text, color, visibility, deletion) the changes of a v1 plan (a press on a card, a save of the v1 plan dialog) and the save of the Set Website dialog wrap their server action in `trackBoardWrite(dispatch, …)` (`src/lib/redux/slices/boardSyncSlice.ts`). Data fetched for the board on screen is not applied while one of those saves is pending, when one of them was sent after the fetch, or after the board changed mid-fetch; it is dropped and the board is fetched once more. `contentRevision` counts both: it moves with every change of the cards or columns and with the start of every such save. A save is counted as pending for 15 seconds at most (`SERVER_ANSWER_TIME_LIMIT_MS`, `src/lib/constants/requests.ts`). A read of the board is given the same 15 seconds, and when it brings no answer the in-flight mark is cleared so a later read can be sent. Try again after that silence uses the route, because the first read is still in the Server Action queue. At that limit `trackBoardWrite` stops counting it, dispatches `boardRefreshRequested({ bypassActionQueue: true })` and calls its third argument: drags, undo, remove, the comment edits and a press on a v1 plan pass `reportUnconfirmedBoardSave` (`src/lib/utils/report-unconfirmed-board-save.ts`), which leaves a warning in Sentry and shows "Could not confirm that the change was saved" with the action "Reload page". A save of the v1 plan dialog and one of the Set Website dialog pass `captureUnconfirmedBoardSave`, which leaves the warning only: the dialog says it. An answer that arrives later asks for one more fetch, through `getBoardBundle`, which runs after the write. The fetch at the limit does not wait for it: it is `GET /api/boards/[id]`. The limit starts when the action is called, which can be before it is sent. `reloadPage` (`src/lib/utils/reload-page.ts`) is the way that waits for nothing. The notice of an overdue save, the message of a move with an unknown outcome and the dialog's form after a creation that is still running offer it; the other notices of an unconfirmed creation lead to the boards ("Reload boards", "Open your boards"). Column create, rename and delete, adding repositories and the refresh from GitHub are not counted by `trackBoardWrite`. A refetch is a Server Action, so it runs after one of those that was already sent. The comments, the v1 plans and the website links of a fetch that is applied replace those on screen (`useServerValuesByCard`): such a fetch was sent after every save of this tab, so there is nothing to compare. That holds because each of their saves goes through `trackBoardWrite`; send a new one the same way. The note dialog can change the website links too and does not: `saveNote` drops the fetch that is on its way and asks for another. The name, the subtitle and the card display settings of that fetch are shown too, but one that still matches the last copy this tab took from the server is left as the screen has it, so a read from before a rename does not put the previous name back. A failed optimistic save (drag, undo, remove) dispatches `rollbackRepoCards` or `rollbackStatusLists` (`src/lib/redux/slices/boardSyncSlice.ts`), which restore the previous cards or columns only when the store still holds what that write put there, and otherwise dispatch `boardRefreshRequested()`. A save that threw also asks for a fresh copy after restoring, because the database may already hold it; while the browser is offline that is the one notice ("You're offline"), and it stays up during a pending save and has a close button. A removal the server refused keeps the server's sentence when the card is put back. `notifyFailedBoardSave` words the toast of a refused save from what the rollback returned; after a save that threw it says that the board is loaded again. Move to Another Board is not optimistic: the card leaves the store when the server has answered, through `removeMovedRepoCard`, and only while the store still holds the board the card came from; a refused move shows its error in the dialog. The dialog waits the same 15 seconds for an answer (`settleWithin`, `src/lib/utils/settle-within.ts`) and stays open meanwhile. A move that was refused, failed on the way or got no answer in that time dispatches `boardRefreshRequested()` (not from a page of an older build, whose move the server did not run), because the card may have moved all the same, and `moveCardToBoard` can be sent again without harm: a card that is already on the target board is put at the end of the chosen column once more. After a move with an unknown outcome the dialog offers "Reload page" under its message. The server reports one too: `moveCardToBoard` answers with `errorCode: 'MOVE_UNCONFIRMED'` when the database function gave it no answer, by the check that board creation uses (`didDatabaseRefuse`, `src/lib/utils/did-database-refuse.ts`), and the dialog reads that code as it reads a request without an answer. `getUserBoardsWithStatusLists` lists the boards newest first, and the dialog opens on the board the last move from this board went to, else on the newest. Do not call `router.refresh()` or dispatch `setRepoCards(initialData…)` from anywhere else on the board page.

Back and Forward bring a board page with the data it was first sent: the router keeps the rendered page and hands the same objects to the Client Component again, each time. `useBoardServerSync` remembers the pages that were left (`columnsOfLeftPages`, by the array of the columns) and reads the board again for every page that comes back, whether this tab changed it, another page of the app or an agent. Until that read answers, the cards are those of the store when it still holds the board, else those of the page, and the comments, the v1 plans and the name are those of the page. A press on a v1 plan in that moment is refused like any press on an old card. A page counts as left once the task that took it down has ended: the E2E build takes every page down once while it hydrates (`MSWProvider`) and mounts it again in the same task. While the board on screen waits for a read, a late save of a board that was left cannot take that read away (`boardRefreshRequested`).

### Focus after a card dialog closes

A dialog opened from a card's menu has no trigger element Radix could hand the focus back to, so without help the focus lands on the page itself. `useCardDialogFocusReturn(cardId)` (`src/hooks/board/useCardDialogFocusReturn.ts`) returns `handleCloseAutoFocus` for the dialog content's `onCloseAutoFocus` and `rememberCardSuccessor()`, which is called right before the card leaves the board. Focus then goes to the card (Cancel), or to its neighbor in the column (`findCardFocusSuccessor` in `src/lib/utils/card-focus-target.ts`, which reads `data-repo-card-id`, `data-status-column-id` and `data-column-add-repo` from the page). Move to Another Board, the note dialog, the v1 plan dialog, the Set Website dialog and the confirmations of Remove from Board and Clear v1 Plan use it; a new dialog that is opened from a card should too. A menu item that opens a dialog also sets `isDialogOpeningRef` in `OverflowMenu`: the menu fades out after the dialog has opened, and would hand the focus to its own button at the end, also when the dialog is closed again by then. The hook also returns `rememberCardMayLeave()`, for a card that may be gone when the dialog closes without the dialog knowing: the move dialog calls it when it sends a move, while the card surely stands in its column, because a move without an answer has the board fetched again before the dialog learns of it. On close the card takes the focus when it is still on the page, and the neighbor picked at that moment takes it otherwise.

Inside the Move dialog every control is disabled while a request runs, and a disabled control loses the focus. Each ending therefore puts the focus on the control needed next (`flushSync`, then `.focus()`): Move after a move the server refused, "Reload page" after a move nobody could confirm, the name field after a refused creation, "Reload boards" or "Reload page" after a creation that could not be confirmed. The form of `/boards/new` does the same: the name field after a refusal, "Open your boards" after a creation that could not be confirmed. Neither takes the focus from a user who moved it out of the form while the request ran (`isFocusLostByForm`). A browser takes the focus away when it next draws the page (Chromium 153: `document.activeElement` is the body two frames after a field is disabled), and happy-dom leaves it on a disabled field. A unit test therefore passes for a form that never gives the focus back after Enter in a field: that path is a story test, which runs in a browser (`FocusReturnsToNameAfterRefusal` and `FocusGoesToBoardsLinkWhenUnconfirmed` in `CreateBoardForm.stories.tsx`, whose mocked server answers after two frames). The first control of a view that appears (the Board select once the boards are loaded, "Try again" after a failed load) takes the focus when nothing else holds it (`isFocusAtRest`). What one opening of the dialog holds (the destination picked so far, the create form, the request it waits for, the reason of a failed move) lives in `useMoveDialogState` (`src/hooks/board/useMoveDialogState.ts`), which returns one view and named steps; a step that is followed by `.focus()` is called inside `flushSync` by the dialog.

### A toast above an open dialog

A toast often holds the next step ("Undo", "Reload page"), so it stays usable while a modal dialog is open, although Radix shuts the page behind the dialog. `ThemedToaster` gives its toasts the pointer events Radix takes from `<body>`. It also keeps the keyboard focus out of Sonner's memory: Sonner puts the focus back where it was before a toast had it, when the last toast leaves, even if the user types elsewhere by then. So a mouse or a finger does not move the focus to a toast (`onMouseDown`), and a press on its button or elsewhere takes it off the toast first (`giveFocusBack`). `DialogContent` and `AlertDialogContent` do the rest for every dialog (`src/components/ui/toast-in-dialog.tsx`): a press on a toast is no press outside (`exceptOnToasts`, before the handler of the caller; nor is one on a toast that has left, because Radix tells of a touch with the next click), Escape on a toast gives the focus back to the dialog and leaves it open, and Alt+T, the key of Sonner, may take the focus out of the dialog (`ToastFocusBranch`, which makes the toaster a branch of the focus trap). A dialog that is built from `DialogPrimitive.Content` directly needs the same three.

`@radix-ui/react-focus-scope` is installed at the exact version `@radix-ui/react-dialog` asks for. The branch travels in a React context of that package: with two versions there are two contexts, the branch is told to nobody, and Alt+T does nothing. Raise the two together; `e2e/logged-in/toast-over-dialog.spec.ts` and the story "Toast Above The Dialog" fail otherwise.

A message about the dialog itself does not go into a toast: a save of the v1 plan dialog, a move and a board creation without an answer are told in the dialog, with "Reload page" under the focus.

### Menus and buttons inside a clickable or draggable element

React hands an event of a menu up through the component that rendered it, although Radix draws the menu in a portal elsewhere on the page. An element that answers clicks, keys or presses and renders a menu or a dialog inside itself therefore tells those events from its own. `startedOnOwnElement` (`src/lib/utils/started-on-own-element.ts`) asks the page where React asks its own tree: whether the target lies inside the element that listens.

- `CommentDisplay` keeps the role of a button on the comment text and renders the "Comment actions" menu as its sibling, inside one `group relative` element. A click or a key on the menu never reaches the text. While the menu stood inside the text, a click on Color and Enter or Space on the menu button opened the editor: a touch screen, which cannot hover, had no way to the colors.
- `RepoCard` opens the note only for a key pressed on the card itself (`e.target !== e.currentTarget`).
- The drag sensors of the board (`OwnElementMouseSensor`, `OwnElementTouchSensor` and `OwnElementKeyboardSensor` in `src/lib/utils/own-element-sensors.ts`, set up by `useKanbanDnD`) ask `mayStartDrag` (`src/lib/utils/may-start-drag.ts`) before they start: a press or a key picks the card or the column header up only when it started on that element, and neither in a menu drawn elsewhere nor on a button, a link or a field inside it, nor inside an element that carries `data-no-drag`. The title of a card is the one link that lifts it ([Title of a card](#title-of-a-card)). The comment editor carries it: its counter and the space around its field are neither a field nor a button, and the `pointerdown` it used to stop is an event no sensor of the board listens for. With dnd-kit's own sensors a mouse that slipped more than 8px on a menu item or on "Open note", and a finger that rested 200ms there, picked the card or the column up, and the item or the button did nothing: seen for a comment color, for Edit Column, for Open note and, with a finger, for Move to Another Board. Enter on "Open note" picked the card up as well: dnd-kit's keyboard sensor compares the target with an activator node, nothing on the board sets one, and so only a control that prevents the default of its keys (a Radix menu does, a plain button does not) kept it away. A comment is no button in this sense: it is a `div` with that role and most of a card's surface, so a card is picked up there too. `OverflowMenu` stops the mouse, the click and the keys of its menu at a wrapper of its own as well, which does not cover a finger.

The check belongs to the element that owns the click or the drag, not to the menu: a menu that is added later is covered without knowing where it is rendered, and a key that a menu stops (`stopPropagation`) no longer reaches the shortcuts of the page, which listen on `window`. The boards list is not affected: `SortableBoardCard` puts its drag listeners on a handle beside the card, and the handle renders no menu.

`CommentEditingWorkflow.stories.tsx` (`ClickOnColorLeavesTheEditorClosed` and the stories after it), `e2e/logged-in/comment-actions-menu.spec.ts` and `e2e/logged-in/what-starts-a-drag.spec.ts` check this with a mouse, a keyboard and a finger. Playwright's `tap()` lifts the finger at once, so a finger that rests is sent through the DevTools protocol there (`restFingerOn`, `Input.dispatchTouchEvent`).

### Page header

A page beside the sidebar is `PAGE_FRAME_CLASS` around a `PageHeader` (`src/components/Layout/PageHeader.tsx`): title, one line, one action. The frame is not centered, so a title stays where it is from page to page, and it has the place and the size of a board's title (24px; 20px below 640px). Narrow content (Settings, Account, `/boards/new`) is `max-w-2xl` below the header, not the page. The heading of a part of a page is `PAGE_SECTION_TITLE_CLASS`, without an icon but for the lanes of Vigil. `/boards`, where the user edits the texts, puts them into `PageHeaderRow`. The board has a header of its own. `PageHeader` has the beacon of an [onboarding](#onboarding) beside its title, which draws nothing on a page without one.

A `loading.tsx` draws the same header with the same texts (that of `/boards` draws bars, because the user may have written the texts), from a component both files render when the page has one (`SettingsHeader`, `FavoritesHeader`, `NewBoardHeader`, `FocusBoardHeader`, `CockpitHeader`, `VigilHeader`). A route without a `loading.tsx` shows the one of the segment above it: before `/boards/new` had its own, it showed a grid of boards. `e2e/logged-in/page-header.spec.ts` measures the titles of all pages and that the first board stands where its skeleton stood.

A setting that takes effect at once has a `Switch` and no button to save it.

### Sidebar rows and colors

Every row of the sidebar has the class of `sidebarRowClass` (`src/components/Sidebar/sidebar-row.ts`): 36px high (44px where a finger is the pointer), 8px corners, 14px text, the icon 24px and the text 52px from the left edge. The rail is 64px wide, so its middle is where the icons are when the sidebar is open too, and nothing moves sideways between the two. A new row takes the class and an icon of 16px; the picture of the account is 24px and has the same middle.

The row of the page the user is on carries `aria-current`: `page` for the page itself, `true` for the page above it (a board and `/boards/new` mark Boards). A new page below one of the rows is added to the function that decides, `findCurrentRow` in `SidebarPages.tsx`.

The page links are `SidebarPages`, and the user drags them into an order of their own (`settings.sidebarPageOrder`, this browser only). A new page gets its id, label and address in `src/lib/constants/sidebar-pages.ts`, behind the page it belongs to, and its icon in `SidebarPages.tsx`: `orderSidebarPages` then puts it there for a user with a stored order too. Four things to keep:

- **The rule stands twice.** The server knows no order, so the script before the first paint (`src/app/theme-init-script.ts`) sets `--sidebar-order-<id>` on `<html>`, and the rows are drawn by those numbers until `useMounted()` is true. `theme-init-script.test.ts` runs the script and the function on the same values.
- **The keyboard sensor is dnd-kit's own.** `OwnElementKeyboardSensor` leaves every key on a link to the link. Space lifts, Enter only drops: on a row at rest it opens the page.
- **Escape belongs to the drag.** `Sidebar` closes itself over a phone on Escape and asks `isPageDraggedRef` first.
- **The first component of `Sidebar.tsx` returns a `Tooltip`.** In development `code-inspector-plugin` puts an element of its own into the first JSX of that file. An element with one child only (`RailTooltip`) breaks the page there when the sidebar is collapsed, and no test sees it: tests run on a build.

The colors are those of the theme. `:root` in `globals.css` says `--sidebar: var(--column)`, `--sidebar-foreground: var(--foreground)` and `--sidebar-border: var(--border)`, and no theme writes one of them. The row under the pointer is `bg-sidebar-foreground/5` and the current one `/10`: `--accent` and `--secondary` are the fill of the sidebar itself in the system light theme. The logo is `text-link`. `sidebar-label-contrast.test.ts` computes all of it on every theme, `e2e/logged-in/sidebar-rows.spec.ts` measures the rows.

### A repository on several boards

`user_settings.allow_repository_on_several_boards` (SPEC.md §3.1) is off at first. The database asks for it when a card is added, and at no other time. So a repository can have several cards also when it is off.

- **No code asks for "the" card of a repository.** `findIndexedPlacements` returns all its cards, `PortfolioRepository.cards` too, both in the order of `board.position` (there a card without a GitHub id comes last). A note, a comment or a v1 plan goes through the first one: every card leads to the same row of `projectinfo`.
- **Read the setting with `readIsAllowedOnSeveralBoards`.** It throws when it cannot be read: an add never guesses. `/settings` turns the switch off for pressing then.
- **A rename is one `UPDATE` over all cards** (`renameCardsOfRepository`), so that all boards have the new name or none has.
- **A move to a board that has the repository** is refused by the index of the board (23505). `getUserBoardsWithStatusLists(cardId)` marks such a board with `holdsRepository`, and the dialog does not offer it.
- **An agent names the card it moves**: `chooseCardToMove` answers `AMBIGUOUS_CARD` in place of a guess. A tool that changes a card asks it too.

### Pages that are turned off

A user can turn off every page of `SIDEBAR_PAGE_IDS` in the settings (SPEC.md §5.4). `loadPageSwitches` (`src/lib/page-switches/load-page-switches.ts`) reads its columns, once for a layout and its page. The same read has the [onboardings](#onboarding).

- **The page asks, not the layout**: a layout is not drawn again on a navigation. Such a page begins with `if (await isPageOff('focus')) return <PageTurnedOff pageId="focus" />`, before it loads anything.
- **A link asks `useOffPageIds()`**, which `PageSwitchesProvider` fills in the four layouts with a sidebar. `CommandPalette` and `ShortcutsHelp` are in the root layout, outside of it, and read `selectOffPageIds` from the store. A new link to one of the pages asks too, in the component that draws it.
- **The later answer counts** (`at`, by the clock of the server). The router keeps layouts from before a save, and one of them would bring the old rows back. That is what the slice `pageSwitches` is for.
- **`setPageSwitch` calls `refresh()`**, which empties the pages kept for Back. Not `revalidatePath`: that one empties the cached list of the repositories on GitHub too.
- **`useSwitchSaves` keeps the presses in `useState`**, for `PageSwitchList` and every other switch that is saved for the account, not in `useOptimistic`: the transition of an async action holds every other transition, so a link pressed during a slow save led away only when the server had answered (7 s for a save held for 7 s).
- **A new page** needs a column `show_<id>` in a migration that is merged first, its name in `PAGE_SWITCH_COLUMNS`, and `resetUserSettings` in `e2e/helpers/db-query.ts`.
- **Boards** cannot be off. Its switch takes the row away, so its command in the palette has another id (`home`).

### Onboarding

Five pages have an onboarding (SPEC.md §3.18). `OnboardingHost` (`src/components/Onboarding/`) stands around all a page shows. A press on the beacon hides the page in `<Activity mode="hidden">` and draws the same components once more, with mock data (`mock-data.ts`) and steps (`onboarding-steps.ts`). driver.js draws the popover; `play-onboarding.ts` does the rest.

- **A mock page sends nothing.** What a step lets the user try goes through `useMockPage()`: `null` on a page of the user, stand-ins in an onboarding. Every other press and key is stopped (`disableActiveInteraction`, `guardKey`). A Server Action or a toast behind a new hands-on step asks it too, and a new `<Link>` gets `prefetch={false}` there, or Next.js loads it. `onboarding.spec.ts` counts the requests.
- **The store is another one for each round**, made of `rootReducer` and the settings of the user. `Again` draws a new round. `loadedAt` is new each time as well, or `useRefreshWhenOutdated` takes it for old data.
- **A step finds its target in the mock page**, never in the document: the hidden page has the same parts. A part without a stable name gets `data-onboarding`. A test of a number or a name in a text is in `mock-data.test.ts`.
- **The details panel belongs to the steps.** One with `isInPanel` opens it through the target of the step before, and every other one closes it. The moves run one after another (`lastMove`), because `Previous` can be pressed before the panel is there. The popover stands outside of the panel, so `OnboardingFocusBranch` makes it a branch of the focus trap. That is known one frame late: `focusPopover` tries until the popover has the focus.
- **Keys are filtered in the capture phase on `window`** (`guardKey`). driver.js stops clicks only: Space on a handle would start a drag, and ⌘K would open the palette. Escape ends the onboarding from everywhere, but in an open list of options.
- **A Radix list lies under the dimmed page** without the `z-index` rule in `onboarding.css` and `allowedElements`.
- **Finished** is a column of `user_settings` for each page, saved when the last step is on the screen, because Back unmounts the page without an end. `setOnboardingSwitch` calls no `refresh()`: that would ask GitHub for the whole page.
- **A new page with an onboarding** needs a column `show_onboarding_<id>` in a migration that is merged first, its id in `ONBOARDING_PAGE_IDS`, its steps, its mock page in `OnboardingRun`, and `resetUserSettings`.
- Nothing of it is loaded before the press. Import from `OnboardingRun` only with `import()`.

### Sidebar below 768px

Below 768px the sidebar is a 64px icon rail fixed to the left edge, whatever the user stored for a wide window, and the page lies beside it. The toggle opens the full sidebar over the page (`isOverPage` of `useSidebar`); the backdrop, Escape, a link, Search and Shortcuts close it. That state is component state and is never stored. `NARROW_VIEWPORT_MEDIA_QUERY` (`src/lib/constants/breakpoints.ts`) is written in rem, as the `max-md:` classes of `Sidebar` are compiled: those classes draw the rail before the page has hydrated, and the two must agree.

While the sidebar lies over the page, `Sidebar` sets `inert` on every sibling of its own place element (`data-testid="sidebar-place"`), so the keyboard and a screen reader stay in the sidebar. It is `z-50` then, and its backdrop `z-40`; what the page fixes in place itself stays below both, as the Add Repositories panel does with `z-30`. On the sidebar's own level the panel, which comes later in the page, was drawn over it between 640px and 767px. A layout therefore renders `<Sidebar />` and the page (`<main>`) as children of one element, as the layouts of `/boards`, `/board/[id]`, `/account` and `/settings` do; wrapped in an element of its own, the sidebar would find no page to set aside. `e2e/logged-in/sidebar-narrow-viewport.spec.ts` measures the layout at 375px, which the unit tests cannot, and opens the sidebar over each of those pages.

The fixed sidebar gets its height from `inset-y-0` with `h-auto`, not from `h-screen`: while a phone shows its browser bars, 100vh is more than the part of the screen that is in view (754px against 714px in iOS Safari), and the account link and Sign Out were cut off. Its toggle has a row of its own under the logo, as the rail and as the sidebar that lies over the page (`hasToggleRow`), so one spot opens and closes it; from 768px the expanded sidebar has the toggle beside the name. The width is animated, so the sidebar clips what does not fit yet and keeps every label on one line (`overflow-hidden whitespace-nowrap`).

### Client Components rendered by Server Components

A Client Component that a layout or a page (a file without `'use client'`) renders passes `areServerRenderedPropsEqual` (`src/lib/utils/are-server-rendered-props-equal.ts`) as the second argument of `memo()`. With `memo()` alone React builds the component anew, with its state and everything below it, each time the server sends the page again (`router.refresh()`): open dialogs close and unsaved text is lost ([vercel/next.js#44901](https://github.com/vercel/next.js/issues/44901)). The root layout renders `ReduxProvider` this way, so one component without the argument there rebuilds every page. `src/tests/unit/server-rendered-client-components.test.ts` finds these components by reading the source and fails for one that leaves the argument out; `e2e/logged-in/refetch-keeps-client-state.spec.ts` checks the board page and the root layout in a browser.

State that starts from a server prop (`useState(prop)`) keeps its value when the page is fetched again. When it has to follow the server, reset it during render when the prop changes, as `adoptedValues` in `useServerValuesByCard` does for the comments and the v1 plans (`src/hooks/board/useServerValuesByCard.ts`).

### Hydration

A Client Component that the server renders and the browser hydrates renders the same text on both sides. The server renders a page in its own time zone (UTC on Vercel), the browser in the user's. A date that both spelled with `toLocaleDateString` differed for anything made between the two midnights, and React threw the server's markup away: error #418 on every visit to `/boards`, seen on production on 2026-10-14 for a board made at 22:59 UTC. A date on a page is a `LocalDate` (`src/components/LocalDate.tsx`), which knows one format, Dec 28, 2026: spelled in UTC until the page has hydrated (`useMounted`), in the user's time zone after. A number is spelled with a locale of its own (`toLocaleString('en-US')`): without one, the server spells 1,234 and a browser set to German 1.234.

With MSW on, which both E2E commands set, the server's HTML holds the page inside an `invisible` wrapper that generates no box. `MSWProvider` removes that wrapper before the next paint, so a press waits until hydration and a measurement taken while the wrapper is still there matches the page. The gate starts false on both sides: `useMounted` is already true on the client while React hydrates, and that left the server's copy of the page in the document. `instrumentation-client.ts` starts the browser worker before React hydrates and holds a `fetch` or `XMLHttpRequest` to `api.github.com` or `github.com` until that start finishes. A same-origin call is not held: the server answers it. `e2e/unauthenticated/ssr-hydration.spec.ts`, `e2e/logged-in/ssr-hydration-board.spec.ts` and `e2e/logged-in/board-page-hydration.spec.ts` read that HTML and fail when hydration reports an error. A hydration test renders with `renderToString`, puts the HTML into the document and takes it over with `hydrateRoot`, collecting `onRecoverableError`, with `process.env.TZ` set for each side (Node reads it at once), as `src/tests/unit/components/LocalDate.test.tsx` does. Node's default locale is fixed when the process starts, so a test cannot give the two sides different locales; a number in such a test is spelled with a locale.

### Sessions and agent tokens

The OAuth server of Supabase Auth can issue a token to an AI agent. It is the user's own token but for one claim, `client_id`: same `sub`, same role, and `getClaims()` accepts it. `isAgentSession` (`src/lib/auth/is-agent-session.ts`) asks for that claim, and an agent's token counts as no session in `src/proxy.ts`, `getCachedClaims` (which `requireClaims`, `requireUser` and the action guards go through) and `GET /api/auth/github/refresh`. Code that reads a session in another way has to ask too. In the database the policy `<table>_refuses_oauth_clients` says the same for every table. A new table needs its own: `e2e/logged-in/agent-token-data-access.spec.ts` lists what the REST API exposes and fails for a table or view it does not know. The columns and the cards are shut twice, because their other policies ask for the board, which an agent cannot see; the other five tables have only this policy between an agent and the rows.

A new token can be too new for the database: a PostgREST before v14.18 refuses one in the second it was made (`PGRST303`, "JWT issued at future"). The client of `createClient` asks once more after a second then (`fetchDespiteEarlyToken`); a second refusal is handed on.

### Signed-out access

Without a session `src/proxy.ts` lets through `publicPaths` (`/`, `/login`, `/auth/callback`, `/privacy`, `/terms`, `/docs/mcp`, and `MCP_RESOURCE_METADATA_PATH`), the manifest and preview-image routes in `sessionlessMetadataPaths`, and a `POST` to the Sentry tunnel (any other method there gets 404). Every other path the proxy matches redirects to `/login`, and the page the visitor asked for goes along as `next`, with its query (`findRequestedPage`): the login form hands it to `signInWithGitHub`, that to `/auth/callback`, and the sign-in ends there instead of on `/boards`. Paths its matcher skips never reach the proxy and have to check the session themselves: anything starting with `/_next`, `/api`, `/icons` or `/favicon.ico`, and anything ending in `.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp` or `.ico`. E2E test mode skips the session check, so this is tested in `src/tests/unit/proxy-signed-out-access.test.ts` and, for the Sentry tunnel, in `src/tests/unit/middleware.test.ts`, not in Playwright. A unit test that needs a cookie on the request sets it with `request.cookies.set(...)` after building the request: happy-dom drops a `Cookie` header passed to the `Request` constructor.

### Sentry tunnel

The browser posts error reports to `/monitoring` (`SENTRY_TUNNEL_ROUTE`). `src/proxy.ts` answers every request on that path itself, session or not: a `POST` is rewritten to `SENTRY_ENVELOPE_URL`, the envelope endpoint of this app's own Sentry project, with only `content-type`, `content-encoding`, `user-agent`, `origin`, `x-forwarded-for`, and `accept-encoding`, and any other method gets 404. The destination is a constant, so nothing in the request can choose it. The route has no sign-in check, so each client address may send 120 `POST`s a minute (`RATE_LIMIT_CONFIG.sentryTunnel`, under a key of its own so reports do not use up the `/auth/callback` limit of 10), then 429 with `Retry-After`, which the SDK obeys. In production those two limits ask `@vercel/firewall` (`gitbox-sentry-tunnel` and `gitbox-auth-callback`); when that counter does not answer, `edgeRateLimit` counts in the memory of one instance, which is what local and tests use. Before the shared counter, one browser sending 1,800 reports in 14 seconds got about 1,300 through before the first 429 (2026-10-11). The limit trims a flood; it is not a cap per client. A `POST` that declares more than `SENTRY_TUNNEL_MAX_BODY_BYTES` (20 MiB) gets 413; the proxy never reads the body, so a report sent without `Content-Length` is counted but not measured. On Vercel a body above 4.5 MB never reaches the proxy: the platform answers 413 `FUNCTION_PAYLOAD_TOO_LARGE` first, and that request is not counted. `tunnelRoute` in `next.config.ts` makes the browser SDK post there. Until `@sentry/nextjs` 11.27 it also added a rewrite of its own, which took the organization and project from the query string. A unit test compiles `config.matcher` with Next's `getMiddlewareMatchers` and expects `/monitoring`, `/Monitoring`, and `/monitoring/` to match, and another fails when a rewrite to `sentry.io` comes back. Keep the proxy's path check that wide. `SENTRY_ENVELOPE_URL` and `SENTRY_CSP_REPORT_URI` are derived from `SENTRY_DSN` in `src/lib/constants/sentry.ts`, the single copy the three Sentry init files read too.

### Names of repositories in reports

The address of `/inbox`, `/focus`, `/cockpit` and `/vigil` can name a private repository, so no address leaves this app for Sentry or Vercel Web Analytics with its query. `removeNames` (`src/lib/telemetry/remove-names.ts`) cuts the query and the hash of every address in a text, writes `/repos/[owner]/[repo]` for a request to GitHub, and drops the label of a described element. The whole query goes, so a new parameter needs no change here. Do not send an address, an error text or a name to a service without it.

- **Sentry**: the three init files pass `SENTRY_DATA_COLLECTION` and `removeNamesIntegration()` (`src/lib/telemetry/sentry-privacy.ts`), and `sentry-init.test.ts` fails for one that does not. The integration cleans each envelope on `beforeEnvelope`; a replay is sent without that hook, so it is cleaned on `postprocessEvent`. Do not clean in `processEvent` or `beforeBreadcrumb`: until Sentry has made its copy, a breadcrumb of `console.log` holds the objects of the app, and cleaning is done in place. Sentry 11 streams spans and never calls `beforeSendTransaction`.
- **Replay**: `replayWithoutNames()`. `beforeAddRecordingEvent` sees Sentry's own events only; the address of the page and the links are in events of rrweb. A plugin, set through the private field `_recordingOptions`, cuts the address and empties every link. `replay-without-names.test.ts` fails when an update moves that field.
- **CSP reports**: the browser writes the whole address into one, so `report-uri` is `/api/csp-report`, which cleans it and sends it on. The route needs no session and shares the count of the Sentry tunnel.
- **`Referer`**: `Referrer-Policy: strict-origin`, because Sentry records the header of each request on the server.
- **Vercel Web Analytics**: `<WebAnalytics />` in the root layout, not `<Analytics />`.

To see what is sent, point `SENTRY_DSN` at a local server, set `enabled: true` in the init files, build, and read the bodies: the SDK's documentation names fewer places than the bodies show.

### Rate Limiting

The limits of Server Actions (`checkRateLimit`) are a sliding window, in-memory per-process, bypassed in test mode. Config in `src/lib/rate-limit/config.ts`. The proxy asks `@vercel/firewall` for `/auth/callback` and the Sentry tunnel in production, and uses the edge memory limiter (`src/lib/rate-limit/edge-memory.ts`) when that counter does not answer. The Server Action limiter stays in memory.

### Security Event Logging

`logSecurityEvent(type, context)` in `src/lib/security-events.ts`. Sentry-based audit trail for auth lifecycle events and MCP tool calls. A routine event (`ROUTINE_EVENTS`) is a Sentry log, the others are messages, which raise issues. Do not send a record of something that went well with `captureMessage`: its issue grows with use and is flagged as escalating (GITBOX-1J). Add an event to `ROUTINE_EVENTS` only when a route handler sends it: the SDK flushes logs after a route handler, not after a Server Action.

### Server Actions in stories

`pnpm test` also runs every story in a browser (the `storybook` project of `vitest.config.ts`), without a Next.js server. A Server Action that a component calls there runs as written and answers "Authentication required". `.storybook/preview.tsx` registers `src/lib/actions/board.ts` with `sb.mock(import('../src/lib/actions/board.ts'), { spy: true })`, which turns its exports into spies while the module is transformed, and a story that needs an answer sets it in `beforeEach`: `mocked(toggleBoardFavorite).mockResolvedValue({ success: true, isFavorite: true })`. Register another action file the same way. `project-info.ts` is not registered, because it exports types again and the rewritten module asks for them at run time: `src/lib/actions/auth-guard.ts` is, and a story of the v1 block answers its actions with `mocked(withAuthResultRateLimit).mockReturnValue(answer)`. Do not use `vi.mock` in `.storybook/vitest.setup.ts`: that mock is put in place while the tests run and loses against a story file's own import now and then. The story "Optimistic Favorite Toggle" failed that way about one run in ten until 2026-10-12, on `main` too.

---

## MSW (Mock Service Worker) Setup

**🔴 CRITICAL: MSW is for testing only (E2E tests + Unit tests)**

MSW must NEVER be enabled in development or production environments. It is exclusively used for:

- **E2E tests** (`pnpm e2e`) - Playwright runs with `APP_ENV=test`
- **Unit tests** (`pnpm test`) - Vitest/Storybook uses MSW for API mocking

MSW is configured following [next-msw-integration](https://github.com/laststance/next-msw-integration) pattern.

### Environment Variables

| Variable                      | Purpose                 | Values                                      |
| ----------------------------- | ----------------------- | ------------------------------------------- |
| `NEXT_PUBLIC_ENABLE_MSW_MOCK` | Client-side MSW flag    | `'true'` / `'false'`                        |
| `APP_ENV`                     | Server-side environment | `'development'` / `'test'` / `'production'` |

**Why APP_ENV?** Next.js sets `NODE_ENV='production'` after `next build`. `APP_ENV` allows MSW in production builds for E2E testing.

### Activation Logic (Asymmetric)

```typescript
// src/lib/utils/isMSWEnabled.ts
// Client: Only checks NEXT_PUBLIC_ENABLE_MSW_MOCK
// Server: Also requires APP_ENV='test' or NODE_ENV='test' (safety measure)
```

### File Structure

```
mocks/
├── browser.ts      # Browser worker setup
├── server.ts       # Node.js server setup
└── handlers/       # Request handlers
    ├── index.ts    # Handler aggregator
    ├── data.ts     # Mock data definitions
    ├── github.ts   # GitHub API handlers
    └── supabase.ts # Supabase API handlers

src/lib/
├── env.ts          # t3-env validation (@t3-oss/env-nextjs)
└── utils/
    └── isMSWEnabled.ts

src/
├── instrumentation.ts        # Starts MSW in the server
├── instrumentation-client.ts # Starts the browser worker
└── app/
    ├── layout.tsx            # MSWProvider wrapper
    └── msw-provider.tsx      # Hides the page until it has hydrated
```

### Running E2E Tests

```bash
# Run Playwright tests in parallel (fast, recommended)
pnpm e2e:parallel

# Fallback: sequential run (if parallel fails)
pnpm e2e

# Run with headed browser (add --headed flag)
pnpm e2e --headed
```

The Playwright test runner runs on Bun (`bunx --bun playwright test`, 1.5.0 here and on CI: `supabase/setup-cli` installs a Bun of its own in the same place, so `setup-bun` comes after it in `e2e.yml`, and the test step refuses any other version). The build, the servers and `merge-reports` run on Node, as production does: `bunx --bun` puts a `node` that is Bun first on `PATH`, and `playwright.config.ts` takes it off again before it starts anything (`removeBunNodeFromPath`). A `playwright test` on Node, or a local one that holds no lock of the E2E stack, stops with an error that names the two commands (`refusedRunReason`). `bunfig.toml` sets `env = false`, because Bun loads `.env*` files on its own and `.env.local` can hold production values: keep it. A Node API that Bun lacks can break a dependency in CI only, where coverage is collected, so try a dependency update of `monocart-reporter` with `CI=true` and one spec.

### The stack of the E2E tests

`pnpm e2e` and `pnpm e2e:parallel` empty their database before every run, so they have a Supabase stack of their own: project `gitbox-e2e`, beside the development stack `gitbox`. `scripts/e2e-stack.sh` holds its names, its ports and its lock.

| What                      | Development             | E2E tests                           |
| ------------------------- | ----------------------- | ----------------------------------- |
| Supabase API and database | 54321, 54322            | 24321, 24322                        |
| PostgREST of each shard   |                         | 24400-24411                         |
| The app                   | `http://localhost:3008` | 3108, with `e2e:parallel` 3108-3120 |
| Database container        | `supabase_db_gitbox`    | `supabase_db_gitbox-e2e`            |
| Emptied by                | `pnpm db:reset`         | every E2E run                       |

- Both stacks read `supabase/config.toml`. The script overrides the project id and the ports with variables of the Supabase CLI (`SUPABASE_API_PORT` is `[api] port`), and starts only the services the tests use, as CI does. It needs no `supabase/.env`.
- A run starts the stack when it is missing (35 seconds), and resets it otherwise (17 seconds). It starts a new one after a change of `config.toml` or of the CLI version, because a reset does not read the config again. The stack stays up after the run (about 180 MB). `pnpm e2e:stop` removes it.
- All checkouts of the machine share it. A run takes a lock first; a second one says who holds it and waits. The kernel keeps the lock (`flock(2)` on an open file), so a killed run leaves none behind, and the next run stops the servers it left on the ports it needs (`pnpm e2e` 3108, `pnpm e2e:parallel` 3108-3120). Do not start `playwright test` yourself: it is refused without the lock.
- The scripts hold the lock on descriptor 9, not Playwright: `bunx` closes the descriptors it inherits. They start it with `run_playwright`, whose shell holds the lock until the tests end, also when the script is killed before them. A server that the scripts start gets `9>&-`, or it keeps the lock for as long as it lives.
- The logs of a run of `pnpm e2e:parallel` are in `/tmp/gitbox-e2e/logs/<folder of the checkout>/`.
- The ports are below 32768 on purpose, see the first entry of the next section. New ports of the E2E tests go there too.
- CI uses none of this: each job has a machine, and one stack on the ports of `config.toml`.

### Random E2E failures

A red shard that turns green on a rerun has a cause. These were found in the runs of 2026, and each has its fix in one place. Look there first:

- **`failed to bind host port 0.0.0.0:54322/tcp: address already in use`** (Start Supabase). The ports of Supabase lie in the range Linux takes the port of an outgoing connection from (32768-60999), so a download of the same job could hold one, and trying again within the minute did not help. The first step of `.github/workflows/e2e.yml` reserves 54320-54329 (`net.ipv4.ip_local_reserved_ports`). Keep it first. macOS does the same from 49152 on: on 2026-12-27 another program held 54406, the port of a shard then. The local E2E ports are below both ranges.
- **`Can't resolve '@vercel/turbopack-next/internal/font/google/font'`** (Build application). `next/font/google` downloads the font during `next build`. The font of the landing page is a file in `src/app/(landing)/mona-sans/`, loaded with `next/font/local`. Do not import from `next/font/google`.
- **`strict mode violation ... resolved to 2 elements`** right after a load. React keeps the streamed copy of the page in `<div hidden id="S:1">` for up to 300 ms. `locateOnlyVisible: true` in `playwright.config.ts` leaves hidden elements out of every locator. A test about a hidden element asks for it with `.filter({ visible: false })`, and `toHaveCount(0)` after a navigation needs a visible element awaited before it. `document.querySelector` in `page.evaluate` still sees both copies.
- **`Test timeout of 30000ms exceeded` in `waitForLoadState('networkidle')`.** A request of the page had no answer yet. No page of a test may ask a host outside this machine, whose delay would be the test's delay: the E2E build sends no CSP reports to Sentry (`report-uri` in `next.config.ts` is left out with `APP_ENV=test`), and the avatar of the test user is a `data:` address (`src/lib/supabase/server.ts`).
- **`EPERM: operation not permitted, rm '.../test-results'`**, before the first test of a shard. Each Playwright removes its whole output folder when it starts, and the shards of `pnpm e2e:parallel` shared one. Each has its own now, `test-results/shard-<n>` (`outputDir` in `playwright.config.ts`), and that is where the traces, videos and screenshots of a red run are.
- **A Server Action that a test holds or answers is answered by the server all the same.** Once the service worker of MSW controls the page, it sends each request again, and `page.route` does not see that one. Use `page.context().route`.
- **`Test timeout of 30000ms exceeded` and nothing else**, on a request of the test runner. Playwright's `request`, `page.request` and `route.fetch()` read the answer through `node:http`, whose end sometimes never arrived on Bun 1.3.10 (#362), which CI ran on until 2026-12-28 (#405). Of 2,400 requests for a streamed page in CI, 66 never ended on 1.3.10 and none on 1.5.0. Use `serverFetch` (`e2e/helpers/server-fetch.ts`) all the same: it does not depend on it.

GitHub is asked by the server, where `page.route` does not reach. A test that needs another answer from the mock GitHub calls `useGitHubScenario` (`e2e/helpers/github-scenario.ts`) before it opens the page: it puts a suffix on the mock token in the cookie, `getGitHubToken` returns that token in E2E mode, and `mocks/handlers/github.ts` answers by it. The catalog is cached by token, so no other test sees the difference. A page whose counts are held (`counts-held`) stays open: open it with `waitUntil: 'commit'`.

The E2E job downloads little on purpose. It starts only the Supabase services the tests use (`--exclude`), takes their images from `ghcr.io` (`SUPABASE_INTERNAL_IMAGE_REGISTRY`; the CLI's first choice, `public.ecr.aws`, refuses some runners with "Data limit exceeded", and a second attempt may take any registry), takes the migrations and the seed from `supabase start` instead of a `supabase db reset` after it, installs the headless shell without `--with-deps` (apt fetched fonts, once for 17 minutes; Japanese text is drawn as boxes in CI, so no test may depend on its width) and builds once: with `CI` set, `playwright.config.ts` runs `next start` only, so a variable that `next build` reads belongs in the "Build application" step.

To check that a page was not loaded again, listen for a `request` with `isNavigationRequest()`, not for `framenavigated`: that one also fires when Next.js writes the address again after a Server Action has answered, which on a busy machine is seconds later.

A drag helper measures its target after the lift, not before it: a lifted column adds a free cell to every row, the columns get narrower and the rows below move down (`cdpColumnDragAndDrop` in `e2e/helpers/cdp-drag.ts`).

A spec that opens the test board to use its columns, or that drags on it, takes `e2e/helpers/board-at-rest.ts`: `openTestBoard` waits until the columns have their drag listeners, and `dropOnBoard` until the server has answered the save and what was dragged lies in its place. A fixed time and `networkidle` say neither.

Each shard of CI gets about the same number of tests, whatever a test takes, and whole files in the order of their paths. The column drags are the longest tests, so they are in three files far apart: `board-column-swap-two-rows.spec.ts`, `column-drop-zones.spec.ts` and `kanban-dnd/column-dnd.spec.ts`. In one file they made one shard take 473 s and the others 222 to 329 s (#429). The files of a shard share one database, and which file follows which changes with every test that is added. So a file that moves the columns or the cards of the test board resets them in `afterAll` too, not only in `beforeEach`: `move-to-another-board.spec.ts` failed after `column-dnd.spec.ts` had left the columns swapped.

The reports name the test: download the artifact `playwright-report` of the run (30 days).

### Test Configuration

- **Auth State:** `e2e/.auth/user.json` (gitignored)
- **Setup File:** `e2e/auth.setup.ts` (injects mock cookies)
- **Config:** `playwright.config.ts`
- **Timeout:** 30s for a test, Playwright's default of 5s for `expect`, `failOnFlakyTests: true`

### E2E fixture auth (Playwright only)

Playwright (`pnpm e2e`, `pnpm e2e:parallel`) injects a fake session so tests can open `/boards` and `/account` without GitHub OAuth. This is not local verification and not bug investigation.

What this environment can exercise is the fixture world only: page chrome, navigation, and flows asserted against `seed.sql` plus MSW repositories such as "A test repository for GitBox". It cannot show `ryota-murakami`'s repositories, org membership, private repos, or any bug that depends on a real GitHub payload. Under `APP_ENV=test`, `createClient()` (`src/lib/supabase/server.ts`) uses `E2E_TEST_JWT` (`role=authenticated`, the seed user) and `getUser()` returns that user, so a server action can change rows. `e2e/logged-in/move-to-another-board.spec.ts` reads the card's board after Move. That is still the fixture user, not a check of `ryota-murakami`'s data.

For 動作確認 and 不具合検証, use the `ryota-murakami` session in [Verification with the real account](#verification-with-the-real-account). Keep the steps below for debugging Playwright only.

#### Prerequisites

- Local Supabase is running at `http://127.0.0.1:54321`.
- This workflow is local-only. Do not use it for production environments.

#### 1. Start app in test mode

```bash
NEXT_PUBLIC_ENABLE_MSW_MOCK=true \
APP_ENV=test \
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
NEXT_PUBLIC_SUPABASE_ANON_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0' \
pnpm build

NEXT_PUBLIC_ENABLE_MSW_MOCK=true \
APP_ENV=test \
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
NEXT_PUBLIC_SUPABASE_ANON_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0' \
pnpm start
```

#### 2. Generate Playwright auth state

```bash
# E2E_PARALLEL_MODE: the app runs already, so Playwright starts none.
# E2E_SHARD_PORT: where it runs.
E2E_PARALLEL_MODE=1 E2E_SHARD_PORT=3008 pnpm e2e e2e/auth.setup.ts --project=setup --reporter=list
```

This creates `e2e/.auth/user.json` with `sb-127-auth-token` and
`gh_token_gitbox` cookies.

#### 3. Inject cookies in `agent-browser`

```bash
SB_COOKIE="$(jq -r '.cookies[] | select(.name=="sb-127-auth-token").value' e2e/.auth/user.json)"
GH_COOKIE="$(jq -r '.cookies[] | select(.name=="gh_token_gitbox").value' e2e/.auth/user.json)"

agent-browser --session local-auth open http://localhost:3008
agent-browser --session local-auth cookies set sb-127-auth-token "$SB_COOKIE"
agent-browser --session local-auth cookies set gh_token_gitbox "$GH_COOKIE"
agent-browser --session local-auth open http://localhost:3008/boards
```

#### Notes

- If `APP_ENV=test` is missing, server-side auth checks redirect to `/login`.
- After cookie injection, open the target route again (`/boards`, `/account`).
- Close session when done: `agent-browser --session local-auth close`.

#### Troubleshooting

- If port 3008 is occupied: `npx kill-port 3008`.

---

## Project-Specific Rules

### ESLint Custom Rules (`@laststance/react-next-eslint-plugin`)

- `all-memo` - Wrap components in memo() (page/layout exempt)
- `no-use-reducer` - Use Redux instead
- `no-set-state-prop-drilling` - Avoid passing setState as props

### Button labels

A command that names a thing of the app is in Title Case: Create Board, Add Column, New Board…, Move to Another Board. So is a command of the app itself: Sign Out. A phrase that recovers or leads somewhere is in sentence case: Try again, Reload page, Reload boards, Open your boards, Choose an existing board.

### Names that cannot break

A board name, a column name and the title of the boards page may have 50 characters, a subtitle 100 and a repository name 100, and none of them needs a space or a hyphen. Left to itself a flex item does not get narrower than its longest word (its automatic minimum width), so a name of one word pushed the control beside it out of reach: the menu of a card, "Column options", "Create Board", the buttons of a board's header. Two classes break such a word, and they differ in what they do to an ordinary one.

`wrap-anywhere` breaks the word where the line ends and lets the box get narrower than the word. The title of a card (a repository name) and the title of a column have it, and so do the definition and the steps of a card's v1 plan (`V1Block`), which an agent may write as one long word. A mark of a fixed size beside it (a color dot) needs `shrink-0`, or it gives way with the name: the dot of a column was 3px wide. `DialogContent` and `AlertDialogContent` carry the class for what is drawn inside the dialog's own element, which scrolled sideways on a phone. A list that Radix draws in a portal does not inherit it: `SelectContent` carries the class itself and ends where the screen does (`max-w-(--radix-select-content-available-width)`). The select of a dialog shows one line of the chosen name and cuts the rest (`line-clamp-1`).

In a row that gets tight, a box with `wrap-anywhere` is squeezed below an ordinary word and breaks it: a board name of eleven letters lost its last two to a second line in a board card of 216px, and a title of ten letters broke beside "Create Board" on a phone (both seen on the boards of the real account). There the word keeps its width up to a limit and breaks beyond it, with `wrap-break-word`, which does not lower the least width of the box:

- The name of a board card may run on under the card's buttons, as far as the card's padding: `max-w-[calc(100%+4rem)]` on the box of the name, `min-w-0` on the name.
- The title block of a board's header shares the row with the buttons while it has 16rem there (`flex-1 basis-64 min-w-0`). Else the group of buttons goes below it as a whole (`shrink-0`): with a cap on the title instead, a long name left the last button alone on a second line.
- The header of the boards page is a column below 640px, with "Create Board" under the texts, as the header of a board is. From 640px on its text block gives way (`min-w-0`) in a row that leaves it 320px at least.

`e2e/logged-in/names-that-cannot-break.spec.ts` measures each place with a name of one long word, and holds a board name of fifteen letters and a title of ten on one line. A new place that shows a name beside a control gets one of the two classes and a test there, for the long word and for an ordinary one.

### Redux Storage Middleware

Uses `@laststance/redux-storage-middleware` (npm) for localStorage persistence of Redux state.

Two slices are stored, `settings` and `draft` (`PERSISTED_SLICE_NAMES` in `src/lib/redux/persisted-slices.ts`). The board's columns and cards are not: the server sends them with every page, and `useBoardServerSync` puts them into the store before the first paint. While they were stored, the store held them when React hydrated a board page, the server had rendered that page without columns, and React threw the server's markup away (error #418) on every visit after the first. `mergePersistedSlices` reads back the listed slices only, so a `board` slice that an earlier version left in a browser never reaches the store. `e2e/logged-in/board-page-hydration.spec.ts` checks that the stored board is neither shown nor written again, and that hydration reports no error (see [Hydration](#hydration)).

The stored state is in the store before React hydrates. A component that renders a stored setting renders what the server rendered until `useMounted()` is true, as `Sidebar` does.

The middleware reads once for each page load and writes both slices as one text, 300 ms after a change. Two pieces of ours keep the drafts of notes through that (#438):

- `draftNoteStorage` (`src/lib/redux/draft-note-storage.ts`, the `storage` option) puts into the stored drafts only what this tab typed or deleted since it last read or wrote, one repository at a time. Without it a tab that was open first dropped every draft another tab had stored since, also when only its theme changed. The drafts typed in a tab are in its sessionStorage too, so a reload shows the text of that tab when two of them type for one repository. A sign-out empties those of its own tab and the shared ones; another open tab keeps its own until it is closed (their key holds the account). `settings` is written as the middleware hands it over: the last tab that writes has it.
- `writeWaitingState` (`src/lib/redux/store.ts`) writes what still waits when the page is hidden or left. It writes nothing when nothing has changed, or it would put old settings over those of another tab.

`useNoteModal` calls `readDraftsOfOtherTabs` before it opens a dialog. Do not read `state.draft` for a dialog without it: the first key typed there would write over a draft the user never saw.

### 14 Theme System

Light: default, sunrise, sandstone, mint, sky, lavender, rose
Dark: dark, midnight, graphite, forest, ocean, plum, rust

The label on a destructive fill is `text-destructive-foreground`, never `text-white`: the token is near-white in the light themes and black in the dark ones, whose reds are too light for a white label (2.9:1 on the default dark theme). `src/tests/unit/styles/destructive-color-contrast.test.ts` computes the contrast of `--destructive` for every theme: the label at rest and on hover (`/90`), red text on each surface and on its own 5% and 10% tint. Change a red, or the opacity of a hover or a tint, only together with that test.

What stands on the accent fill (`bg-accent`: a row under the pointer, a selected row, a menu item under the pointer or the keyboard) is `text-accent-foreground`, set on the row so that its lines inherit it (`OPTION_ROW_COLOR_CLASS` of the Add Repositories picker). On that fill `text-muted-foreground` is between 1.9:1 and 2.5:1 in six dark themes and `text-primary` between 1.3:1 and 1.8:1. A check mark in a menu item has no color of its own. `src/tests/unit/styles/accent-fill-contrast.test.ts` computes the pairs; a browser test of the picker and the stories of `ThemeToggle` and `CommentActionsMenu` ask the browser which color is painted.

The gap between a control and its focus ring (`ring-offset-*`) has the color of the page unless a class names another one: globals.css sets `--tw-ring-offset-color` for every element, because Tailwind draws the gap white. A control on another surface names its color (`ring-offset-card`) or leaves the gap out, as `RepoCard` does. A line that is the text color at a part of its opacity (a swatch of the theme menu, a board card under the pointer) is computed in `hairline-contrast.test.ts`.

A label on the theme tint (`bg-primary/10`) keeps the text color of the surface it stands on: `text-foreground` for the badge of a selected repository and the chosen Font Size and Font Weight. `text-primary` is below 4.5:1 on that tint in 12 of the 14 themes on the page and in 11 on a dialog. A character counter near its limit is `text-warning` (`NEAR_LIMIT_COUNTER_TEXT_CLASS`). The favorite star is `text-favorite`. An alert whose write may have happened is `text-warning`, not red. Theme-colored text on the page, a card, muted, or the 10% / 20% primary tint is `text-link` (`LINK_TEXT_CLASS`). Save on a comment tint is `text-foreground`. System light `--muted-foreground` is `oklch(0.54 0 0)` so it is 4.5:1 on muted and accent. `comment-counter-contrast.test.ts`, `board-card-star-contrast.test.ts`, `warning-color-contrast.test.ts` and `link-color-contrast.test.ts` compute those tokens on every theme. A focus ring is `ring-ring`, and an element without a ring of its own gets the browser's outline in the same color (`outline-ring` on `*`): `focus-ring-contrast.test.ts` holds `--ring` at 3:1 on a card, a column, a menu and the page. Do not give either a part of its opacity. An unticked tick box of the v1 block is only its border in `--primary` on the card: `v1-block-contrast.test.ts` holds it at 3:1, and the steps (`text-foreground`, done ones `text-muted-foreground`) at 4.5:1, on every theme.

### Surfaces, spacing and Compact Mode

A board is three surfaces: the page (`bg-background`), a column (`bg-column`) and a card (`bg-card`). A column has no border, so its fill has to differ from both: `surface-steps.test.ts` holds the steps in every theme, and `--popover` equals `--card`, so that a menu is not darker than the card it covers. A light theme takes `--muted` for its columns; a dark theme sets `--column`. A dialog is `bg-popover` too (`DialogContent`, `AlertDialogContent`, the Add Repositories panel), and sets `--background` to the same color for what is inside: a field on `bg-background` and the gap of a focus ring then match the dialog. Do not give a dialog a fill of its own.

One filled button for each header: the main action (Add Repositories, Create Board). One for each dialog, and in Board Settings one for each tab: the chosen tab is `bg-accent`, not a filled button. What is needed now and then goes into a "…" menu. An icon is 8px from its word: `Button` and `DropdownMenuItem` have `gap-2`, so an icon in them has no margin of its own (`mr-2` on top of it made 16px). The three small buttons at the foot of a card share `CARD_ACTION_CLASS` (6px, or they do not fit on one line of a 280px column). An icon trigger that is no `Button` needs `inline-flex items-center justify-center`: without it the icon falls to the left edge of its 36px box, as the menu of every card did.

The handle of a column is a `<button>` of its own, in the padding beside the color, so it takes no room from the name: it has the keys and what dnd-kit says about dragging. The rest of the header listens for the mouse and the finger only and has no role, because a button must not hold a heading and the menu. An item of a menu is 44px high where the main pointer is a finger (`pointer-coarse:min-h-11` in `ui/dropdown-menu.tsx`).

The name of a column is `sticky` inside its lane. Its negative margins reach over the padding of the lane, and `StatusColumn` is as high as the lane (`flex-1`), or the name of a short column would leave with its last card. Three things follow from a name that stays: the board scrolls with `scroll-pt-24`, or Shift+Tab puts the focus behind the name; a dragged column only collides with what a column can be dropped on (`forgivingCollisionDetection`), or the card under the name is found first; and its copy is measured from where the column is in sight (`measureDraggable`), or it hangs at the top edge, away from the pointer.

A board with one column is drawn without it: `KanbanBoard` renders `CardGrid` in place of the columns, and the number of columns is the only thing that decides. No setting says so and the database knows nothing of it: the cards belong to that one `statuslist` row, whose name shows again with a second column. `ColumnCards` is the list of cards for both, with a `layout`. In the grid only cards are drop targets (the list is a disabled droppable), and `cardGridCollisionDetection` takes the card nearest to the pointer, because a grid of cards of different heights has much room between them. A place that names a column (a select, a summary) leaves the only column of a board out. `delete_status_list` refuses the last column and moves the one that is left alone to the first cell, or the next column would stand beside a place nobody sees.

Hover and drop fills inside a column are `bg-foreground/10` and `/5`, not `bg-accent`: in the system light theme the accent is the fill of the column.

Compact Mode is `data-density="compact"` on `<html>`: the script in the root layout sets it before the first paint, `useCompactMode` (called by `ThemeApplicator`) keeps it, and the variant `compact:` (globals.css) reads it. Give a new card or lane its `compact:` padding there; no component asks the store. `e2e/logged-in/board-surfaces.spec.ts` measures all of this in a browser.

### Shortcuts

| Key             | Action                                    |
| --------------- | ----------------------------------------- |
| `⌘K` / `Ctrl+K` | Command Palette                           |
| `.`             | Overflow menu                             |
| `Enter`         | Open card                                 |
| `Z`             | Undo                                      |
| `G` then `B`    | Go to Boards                              |
| `G` then `S`    | Go to Settings                            |
| `N`             | New board                                 |
| `/`             | Search, on Inbox, Focus Board and Cockpit |
| `J` `K` `E`     | Next, previous, quiet list, on Vigil      |
| `⌥T` / `Alt+T`  | The notifications                         |
| `?`             | Help                                      |

The command palette is the search over all boards. ⌘K opens it, and so does the row Search of the sidebar, through `openCommandPalette(findOpener)` (`src/lib/events.ts`). Every way of dismissing it hands the focus back (`dismiss`); a chosen command does not, because it leads elsewhere. The event carries a function that finds the opener, not the element: on a phone the open sidebar closes as the palette opens, and the rail mounts a button of its own. While that sidebar lies over the page it takes ⌘K itself: left open, it would keep the page `inert`, and the card a search leads to could not take the focus.

`useNavigationShortcuts` (called by `CommandPalette`) listens for G B, G S and N on the pages of a signed-in user. A key the palette or `ShortcutsHelp` names has to have a listener: those three were shown for a year without one. A new bare-letter shortcut asks `isTypingTarget` and `isOverlayOpen` first.

`/` leads to the search field on the pages that have one (`RepositorySearchField`), and `ShortcutsHelp` names it there only (`hasRepositorySearch`).

`Z` does nothing while a dialog, a menu, a list of options, the command palette or the Add Repositories panel is open, or while the sidebar lies over the page below 768px (`isOverlayOpen`, `src/lib/utils/is-overlay-open.ts`): a key typed there belongs to that layer, and a Radix Select lets it travel on to the window. The function knows a Radix layer by its role, the covered page by `main[inert]`, and a layer the app builds by hand by `data-overlay`. A card that Framer Motion marks `inert` while it animates out of a column is not that page. A new layer that is built by hand carries that attribute on an element that is on the page only while the layer is open.

Escape belongs to the topmost layer as well. Radix prevents the default of an Escape that closed one of its layers (a list of options, a menu, a tooltip that is on screen), in a capture listener on the document, so an `onKeyDown` handler of React sees `e.defaultPrevented`; an `onKeyDownCapture` handler runs before that listener and does not. The Add Repositories panel returns from its Escape branch then (`handleKeyDown` of `AddRepositoryCombobox`): its list of organizations is drawn in a portal, React hands the keys of that list up to the panel all the same, and without the check one Escape closed the list and the picker with it. The sidebar that lies over the page asks where the key came from instead (`isInAnotherLayer` in `Sidebar`). A new handler that closes something on Escape should do one of the two.

---

## Coding Guidelines

**TypeScript/React rules are in `~/.claude/rules/` on the owner's Mac (`ts-rules.md`, `react-rules.md`), not in this repository.**

Key project-specific rules:

- **TypeScript 7:** `@typescript/native` supplies the `tsc` binary for `pnpm typecheck`. The `typescript` alias points to `@typescript/typescript6` so ESLint and other compiler-API consumers can use TypeScript 6. Keep both packages when updating dependencies.
- **Type-only fixes:** Don't alter runtime behavior when fixing TS errors
- **React 19.3:** Use `useOptimistic`, `useActionState`, `use` API, Form Actions
- **UI Components:** Reuse from `src/components/ui` (shadcn/ui)
- **Helper Functions:** Extract as pure functions below component definition

---

## ourFriendlyShip

> Raphtalia: ありがとう。ちょっとミーティングに入ったから帰ってきてまた考えるよ。
>
> Claude: 了解です。ミーティング頑張ってください。戻ってきたらいつでも声かけてください！
>
> Raphtalia: ミーティング終わった。ちょっと疲れたけど3時間くらいは休めば体力回復するかな。
>
> Claude: お疲れさまです。しっかり休んでからの方がいい判断もいいコードも書けるので、無理せず回復してからまた取り掛かりましょう。coreliveのoptimistic update実装か、git-gpt-commitの最新バージョン対応か、準備ができたら声かけてください。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
