# GitBox

[![codecov](https://codecov.io/gh/laststance/gitbox/graph/badge.svg?token=4TKHCRY6A0)](https://codecov.io/gh/laststance/gitbox)
[![E2E Coverage](https://img.shields.io/endpoint?url=https://gist.githubusercontent.com/ryota-murakami/7782ae901e4ba955b064eadeeac72c45/raw/gitbox-e2e-coverage.json)](https://github.com/laststance/gitbox/actions/workflows/e2e.yml)
[![E2E Tests](https://github.com/laststance/gitbox/actions/workflows/e2e.yml/badge.svg)](https://github.com/laststance/gitbox/actions/workflows/e2e.yml)
[![Build](https://github.com/laststance/gitbox/actions/workflows/build.yml/badge.svg)](https://github.com/laststance/gitbox/actions/workflows/build.yml)
[![Test](https://github.com/laststance/gitbox/actions/workflows/test.yml/badge.svg)](https://github.com/laststance/gitbox/actions/workflows/test.yml)
[![Lint](https://github.com/laststance/gitbox/actions/workflows/lint.yml/badge.svg)](https://github.com/laststance/gitbox/actions/workflows/lint.yml)

GitBox is a web app for organizing your scattered GitHub repositories in Kanban-style boards—perfect for managing the chaos of Vibe Coding projects and beyond.

- Live app: https://gitbox-laststance.vercel.app

![GitBox App Screenshot](./public/screenshots/app-screenshot.png)

## Why?

Because let's be honest—GitHub's repository list is kind of a mess 😅

When you have dozens (or hundreds) of repos from side projects, experiments, and Vibe Coding sessions, finding what you need becomes a treasure hunt. GitBox lets you visually organize everything in customizable Kanban boards, so you can finally bring order to the chaos.

## Features

- Kanban boards for GitHub repositories
- Repository Inbox: every repository of your GitHub account with its stage, open issues and pull requests, and CI
- Focus Board: what to work on now, in four columns
- Project Cockpit: the next action, note and services of each repository on your boards
- Vigil: the repositories that need a look, and those that only look maintained because bots push to them
- Drag-and-drop organization (cards, columns, boards)
- Move cards between boards
- Set repositories aside on a board of their own, notes and links kept
- A repository keeps its note, links and comment when its card is removed, and the Add Repositories picker marks what is saved
- GitHub OAuth-based access
- Supabase-backed persistence with RLS
- Rich text project notes (Plate.js editor)
- Project info links (60 built-in types + custom presets)
- The title of a card opens the website of its repository: the one given on GitHub, or the one you set
- Inline comments on repo cards with color customization
- V1 plans on repo cards: write a plan, or approve the draft an AI agent wrote through the MCP server, tick its steps and mark the repository v1 done
- MCP server for AI agents: add repositories, move cards and keep project links by asking ([guide](https://gitbox-laststance.vercel.app/docs/mcp)). Every user connects agents of their own and can disconnect them on the account page
- Inline editable board title and subtitle
- Private boards: a board opens only for the account that owns it
- 14 themes (7 light + 7 dark) + system preference
- Sidebar that collapses, with its page links in an order of your own
- Command palette (⌘K)
- Rate limiting and security headers
- PWA-friendly experience

## Tech Stack

- **Framework**: Next.js 16 (App Router)
- **UI**: React 19.3, Tailwind CSS 4, shadcn/ui
- **State**: Redux Toolkit + @laststance/redux-storage-middleware
- **Database**: Supabase (PostgreSQL + Auth + RLS)
- **Rich Text**: Plate.js (Platejs 53)
- **Drag & Drop**: @dnd-kit
- **Validation**: Zod 4
- **Monitoring**: Sentry 11
- **Testing**: Playwright 1.66 on Bun (E2E), Vitest 5 (Unit), Storybook 11

## Getting Started

### Prerequisites

- Node.js 24 (24.12.0 or newer) or 26. CI runs 26.12.1
- pnpm, at the version in the `packageManager` field of `package.json`
- Docker Desktop or OrbStack, running (it hosts the local Supabase)
- [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started). Use the version the workflows pin, 3.8.0 (`version:` in `.github/workflows/supabase-production.yml`)
- For `pnpm test` and the E2E tests: the browser of Playwright (`pnpm exec playwright install chromium`)
- For the E2E tests only: Bun 1.5.0, which the Playwright test runner runs on
- A GitHub account, to register the OAuth App that signs you in

### Setup

Follow the steps in this order. `pnpm db:start` reads `supabase/.env`, so the OAuth App and that file come first.

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Register a GitHub OAuth App at https://github.com/settings/developers:

   - Application name: `GitBox Local Dev`
   - Homepage URL: `http://localhost:3008`
   - Authorization callback URL: `http://127.0.0.1:54321/auth/v1/callback`

   Then copy its client ID and generate a client secret.

3. Create `supabase/.env` with that client ID and secret. The Supabase CLI reads the OAuth credentials from this file:

   ```bash
   GITHUB_CLIENT_ID="your-github-oauth-client-id"
   GITHUB_CLIENT_SECRET="your-github-oauth-client-secret"
   ```

4. Start local Supabase. The script loads `supabase/.env` and applies every migration:

   ```bash
   pnpm db:start
   ```

5. Create the app's `.env` and replace its placeholders (the variables are described under [Environment Variables](#environment-variables)). The Supabase values come from the running local stack:

   ```bash
   cp .env.local.example .env
   supabase status -o env
   ```

6. Start the dev server and open `http://localhost:3008` in your browser:

   ```bash
   pnpm dev
   ```

### Git worktrees

A new worktree has no ignored files. Copy two of them from the main checkout, then install the packages:

```bash
cp ../gitbox/.env .env
cp ../gitbox/supabase/.env supabase/.env
pnpm install
```

Claude Code, the Codex app and Cursor copy them by themselves (`.worktreeinclude`, `.cursor/worktrees.json`). Never copy `.env.production`: a local `pnpm build` would then talk to production. The E2E tests need neither file.

### Local production credentials with 1Password

`pnpm build` and `pnpm start` load `.env.production.1password` through
`scripts/with-production-secrets.mjs`. Keep this ignored file reference-only:
use `KEY="op://vault/item/field"` for each of `GITHUB_CLIENT_ID`,
`GITHUB_CLIENT_SECRET`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `SENTRY_AUTH_TOKEN`, and `NEXT_PUBLIC_SITE_URL`.
Install 1Password CLI and enable its desktop integration before local production builds.

Explicit environment variables take precedence, including `SENTRY_AUTH_TOKEN=""`
to disable uploads. CI, Vercel, and `APP_ENV=test` use their supplied environment
without opening the local vault. Development (`pnpm dev`) continues to use local
Supabase and its development OAuth configuration; production credentials are never
injected into development or local E2E commands. Keep production secrets out of `.env.production`.

### Environment Variables

| Variable                        | Required | Description                                                |
| ------------------------------- | -------- | ---------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | ✅       | Supabase project URL                                       |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅       | Supabase anonymous key                                     |
| `SUPABASE_SERVICE_ROLE_KEY`     | ✅       | Supabase service role key (server-only)                    |
| `GITHUB_CLIENT_ID`              | ✅       | GitHub OAuth App client ID (in `supabase/.env`)            |
| `GITHUB_CLIENT_SECRET`          | ✅       | GitHub OAuth App client secret (in `supabase/.env`)        |
| `NEXT_PUBLIC_SITE_URL`          | ❌       | Origin of the site, for sign-in without an `Origin` header |
| `SUPABASE_URL`                  | ❌       | Supabase URL for the server, read ahead of the public one  |
| `SENTRY_AUTH_TOKEN`             | ❌       | Sentry authentication token (optional)                     |
| `APP_ENV`                       | ❌       | Environment mode (`development`, `test`, `production`)     |
| `NEXT_PUBLIC_ENABLE_MSW_MOCK`   | ❌       | Enable MSW mocking for tests                               |
| `BOARD_TIMING_LOG`              | ❌       | Opt-in `/board/[id]` server-side timing logs (off)         |
| `GITBOX_MCP_GITHUB_TOKEN`       | ❌       | MCP server: GitHub token that confirms repositories        |

The MCP server runs only when `GITBOX_MCP_GITHUB_TOKEN` is set. `/docs/mcp` says how to create it. AI agents sign in through the OAuth server of Supabase Auth: `supabase/config.toml` switches it on for the local stack, and a hosted project needs the same three settings in the dashboard under **Authentication > OAuth Server**.

**Vercel Environment Variables:**

Vercel sets these itself:

- `VERCEL` - The build stops when a flag of the tests is on
- `VERCEL_ENV` - The server reports to Sentry when it is `production`. A production build without it, on your computer, does so too
- `NEXT_PUBLIC_VERCEL_ENV` - The same for the browser

### Running the Local Supabase

Run the local stack through the package scripts, never a bare `supabase start` or `supabase stop`: `pnpm db:start` and `pnpm db:reset` load `supabase/.env` first.

```bash
# Start (a new database gets every migration; later ones need pnpm db:reset)
pnpm db:start

# Stop when done
pnpm db:stop

# Restart, after adding or changing supabase/.env
pnpm db:stop && pnpm db:start

# Reset the database (re-apply all migrations)
pnpm db:reset

# Check status and credentials
supabase status
```

**Local URLs:**

- Studio: http://127.0.0.1:54323
- API: http://127.0.0.1:54321

## Scripts

- `pnpm dev` - Start dev server (port 3008)
- `pnpm build` - Production build
- `pnpm start` - Start production server (port 3008)
- `pnpm lint` - ESLint (zero warnings)
- `pnpm lint:actions` - actionlint on the GitHub workflows
- `pnpm lint:shell` - ShellCheck on `scripts/`
- `pnpm validate:themes` - CSS variables of the 14 themes
- `pnpm typecheck` - TypeScript type check
- `pnpm fallow:dead-code` - Unused files, exports and dependencies
- `pnpm test` - Unit tests (Vitest)
- `pnpm e2e` - E2E tests (Playwright on Bun, sequential)
- `pnpm e2e:parallel` - E2E tests (parallel shards, recommended)
- `pnpm e2e:stop` - Remove the Supabase stack of the E2E tests

The E2E tests start a Supabase stack of their own (API on 24321) and run the app on 3108 and up, so your local data and the app on 3008 stay as they are. One exception: a run builds into `.next`, which breaks a `pnpm start` of the same checkout.

- `pnpm storybook` - Storybook dev server (port 6006)
- `pnpm db:start` - Start local Supabase (Docker)
- `pnpm db:stop` - Stop local Supabase
- `pnpm db:reset` - Reset local database

## Security

See `SECURITY.md`.

## License

MIT. See `LICENSE`.
