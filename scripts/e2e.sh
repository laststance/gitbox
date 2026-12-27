#!/usr/bin/env bash
#
# Sequential E2E run: one Next.js server, one Playwright process
#
# Runs on the Supabase stack of the E2E tests (scripts/e2e-stack.sh), so the
# development stack and the app on port 3008 stay as they are. Playwright
# builds the app and starts its server (`webServer` in playwright.config.ts).
#
# Usage:
#   pnpm e2e                                   # All specs
#   pnpm e2e e2e/logged-in/favorites.spec.ts   # Arguments go to Playwright
#
set -euo pipefail
cd "$(dirname "$0")/.."

# shellcheck source=scripts/e2e-stack.sh
source scripts/e2e-stack.sh

if ! command -v bunx > /dev/null 2>&1; then
  echo "❌ The E2E tests run on Bun, and bunx is not on PATH. See README.md, Prerequisites."
  exit 1
fi

# Set here, because a shell that ran the check with the real account may have
# the development stack in this variable. The helpers of the specs write there.
export NEXT_PUBLIC_SUPABASE_URL="$E2E_SUPABASE_URL"

# These touch no database: a list of the specs, and the setup project alone,
# which writes the sign-in cookies for an app that is up already
# (E2E_PARALLEL_MODE, see "E2E fixture auth" in CLAUDE.md)
arguments=" $* "
without_setup="${arguments/ --project=setup / }"
if [[ "$arguments" == *" --list "* || "$arguments" == *" --help "* ]] ||
  [[ -n "${E2E_PARALLEL_MODE:-}" && "$without_setup" != "$arguments" && "$without_setup" != *" --project"* ]]; then
  exec bunx --bun playwright test "$@"
fi

take_e2e_lock
free_app_ports "$E2E_APP_BASE_PORT"
prepare_e2e_database
export E2E_SHARD_PORT="$E2E_APP_BASE_PORT"

# In the background, so that a signal reaches this script at once, and with the
# terminal as input, for --debug
run_playwright "$@" <&0 &
PLAYWRIGHT_PID=$!
trap 'stop_process_tree "$PLAYWRIGHT_PID"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
wait "$PLAYWRIGHT_PID"
