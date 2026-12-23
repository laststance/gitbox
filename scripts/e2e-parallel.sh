#!/usr/bin/env bash
#
# Parallel E2E Test Orchestrator
#
# Runs N Playwright shards in parallel, each with its own Next.js server
# and its own PostgREST + PostgreSQL database for true E2E isolation.
#
# MSW mocks GitHub API only. All Supabase/PostgREST calls hit real databases.
# The shard proxies answer /auth/v1 with fixtures, so specs tagged @real-auth
# (REAL_AUTH in e2e/helpers/db-query.ts) skip the shards and run once against
# the main stack after them. Those that open a page or call the MCP server get
# a server of their own, which talks to the main stack too.
#
# The test runner runs on Bun (`bunx --bun`). The build, the servers and
# `merge-reports` run on Node, as in production and CI.
#
# Usage:
#   pnpm e2e:parallel              # Run 12 shards (default)
#   pnpm e2e:parallel --shards 4   # Run 4 shards
#   pnpm e2e:parallel --skip-build # Skip build (reuse existing .next/)
#   pnpm e2e:parallel --grep "kanban" # Filter tests by grep pattern
#
set -euo pipefail

# ─── Configuration ─────────────────────────────────────────────
SHARD_COUNT=12
BASE_PORT=3008
POSTGREST_BASE_PORT=54400
SKIP_BUILD=false
GREP_PATTERN=""
EXTRA_PW_ARGS=()
REAL_AUTH_TAG="@real-auth"

# Local Supabase credentials (matches supabase start output)
LOCAL_SUPABASE_URL="http://127.0.0.1:54321"
LOCAL_SUPABASE_ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0"
LOCAL_SUPABASE_SERVICE_ROLE_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU"
# This app on the first shard. A shell variable wins over .env.production.
LOCAL_SITE_URL="http://localhost:3008"

# What the MCP endpoint (/api/mcp) confirms repositories with, at the mock
# GitHub. Not a real secret.
E2E_MCP_GITHUB_TOKEN="mock-github-provider-token-for-testing"

# ─── Parse arguments ───────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    --shards)
      SHARD_COUNT="$2"
      shift 2
      ;;
    --skip-build)
      SKIP_BUILD=true
      shift
      ;;
    --grep)
      GREP_PATTERN="$2"
      shift 2
      ;;
    *)
      EXTRA_PW_ARGS+=("$1")
      shift
      ;;
  esac
done

# ─── Cleanup trap ──────────────────────────────────────────────
SERVER_PIDS=()
SHARD_PIDS=()

cleanup() {
  echo ""
  echo "🧹 Cleaning up..."
  # Kill all Next.js servers
  for pid in ${SERVER_PIDS[@]+"${SERVER_PIDS[@]}"}; do
    kill "$pid" 2>/dev/null || true
  done
  # Kill any remaining shard processes
  for pid in ${SHARD_PIDS[@]+"${SHARD_PIDS[@]}"}; do
    kill "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
  # Clean up PostgREST containers and shard databases
  bash scripts/e2e-setup-databases.sh cleanup "$SHARD_COUNT"
}
trap cleanup EXIT INT TERM

# ─── Step 0: Verify Bun ───────────────────────────────────────
# Before the reset below: the shards would fail one by one after it, and say
# so in their logs only.
if ! command -v bunx > /dev/null 2>&1; then
  echo "❌ The E2E tests run on Bun, and bunx is not on PATH. See README.md, Prerequisites."
  exit 1
fi

# With --grep, a shard may hold no spec the pattern names, and that is no
# failure. A pattern that names no spec at all is one, and it is told here,
# before the reset and the build.
PW_COMMON_ARGS=()
if [ -n "$GREP_PATTERN" ]; then
  PW_COMMON_ARGS+=(--grep "$GREP_PATTERN")
fi
PW_COMMON_ARGS+=(${EXTRA_PW_ARGS[@]+"${EXTRA_PW_ARGS[@]}"})
if [ -n "$GREP_PATTERN" ]; then
  if ! LISTED=$(E2E_PARALLEL_MODE=1 bunx --bun playwright test --list "${PW_COMMON_ARGS[@]}" 2>&1); then
    echo "❌ No spec to run for --grep \"${GREP_PATTERN}\":"
    echo "$LISTED" | tail -5
    exit 1
  fi
  PW_COMMON_ARGS+=(--pass-with-no-tests)
fi

# ─── Step 1: Verify Supabase ──────────────────────────────────
echo "🔍 Checking Supabase..."
if curl -sf "${LOCAL_SUPABASE_URL}/rest/v1/" -H "apikey: ${LOCAL_SUPABASE_ANON_KEY}" > /dev/null 2>&1; then
  echo "✅ Supabase is running"
else
  echo "⚠️  Supabase not reachable at ${LOCAL_SUPABASE_URL}"
  echo "   Start it with: pnpm db:start"
  exit 1
fi

# ─── Step 2: Reset database ───────────────────────────────────
echo "🔄 Resetting database..."
# A restart can answer 502 after the seed is applied. Any other failure,
# including a seed error, leaves a partial database: shards cloned from it
# make a test pass because a fixture is missing. Print the output either way.
RESET_OUTPUT=$(pnpm db:reset 2>&1) || RESET_EXIT=$?
echo "$RESET_OUTPUT" | tail -20
if [ "${RESET_EXIT:-0}" -ne 0 ]; then
  # A pipeline with grep -q can close early and, under pipefail, look like a
  # failed reset. Match the captured text in the shell instead.
  if [[ "$RESET_OUTPUT" == *502* && "$RESET_OUTPUT" != *ERROR:* ]]; then
    echo "⚠️  db:reset exited with ${RESET_EXIT} (transient PostgREST 502)"
  else
    echo "❌ Database reset failed. Not starting shards from a partial seed."
    echo "$RESET_OUTPUT" | grep 'ERROR:' || true
    exit 1
  fi
fi
echo "⏳ Waiting for PostgREST to be ready..."
for i in $(seq 1 30); do
  if curl -sf "${LOCAL_SUPABASE_URL}/rest/v1/" -H "apikey: ${LOCAL_SUPABASE_ANON_KEY}" > /dev/null 2>&1; then
    echo "✅ Database reset complete"
    break
  fi
  if [ "$i" -eq 30 ]; then
    echo "❌ PostgREST failed to start after 30 seconds"
    exit 1
  fi
  sleep 1
done

# ─── Step 3: Setup shard databases + PostgREST ────────────────
echo "🗄️  Setting up ${SHARD_COUNT} shard databases and PostgREST instances..."
bash scripts/e2e-setup-databases.sh setup "$SHARD_COUNT"

# ─── Step 4: Build application ────────────────────────────────
if [ "$SKIP_BUILD" = true ] && [ -d ".next" ]; then
  echo "⏭️  Skipping build (--skip-build flag, .next/ exists)"
else
  echo "🔨 Building application..."
  NEXT_PUBLIC_ENABLE_MSW_MOCK=true \
  APP_ENV=test \
  NEXT_PUBLIC_SUPABASE_URL="${LOCAL_SUPABASE_URL}" \
  NEXT_PUBLIC_SUPABASE_ANON_KEY="${LOCAL_SUPABASE_ANON_KEY}" \
  SUPABASE_SERVICE_ROLE_KEY="${LOCAL_SUPABASE_SERVICE_ROLE_KEY}" \
  NEXT_PUBLIC_SITE_URL="${LOCAL_SITE_URL}" \
  SENTRY_AUTH_TOKEN="" \
    pnpm build
  echo "✅ Build complete"
fi

# ─── Step 5: Clean previous reports ───────────────────────────
rm -rf blob-report playwright-report
mkdir -p blob-report

# ─── Step 6: Start Next.js servers ────────────────────────────
# One for each shard, and one for the @real-auth specs, on the next free port.
REAL_AUTH_PORT=$((BASE_PORT + SHARD_COUNT))
echo "🚀 Starting ${SHARD_COUNT} Next.js servers (ports ${BASE_PORT}-$((REAL_AUTH_PORT - 1))) and one for ${REAL_AUTH_TAG} (port ${REAL_AUTH_PORT})..."

# start_server <port> <Supabase URL>
start_server() {
  APP_ENV=test \
  NEXT_PUBLIC_ENABLE_MSW_MOCK=true \
  NEXT_PUBLIC_SUPABASE_URL="$2" \
  SUPABASE_URL="$2" \
  NEXT_PUBLIC_SUPABASE_ANON_KEY="${LOCAL_SUPABASE_ANON_KEY}" \
  SUPABASE_SERVICE_ROLE_KEY="${LOCAL_SUPABASE_SERVICE_ROLE_KEY}" \
  NEXT_PUBLIC_SITE_URL="${LOCAL_SITE_URL}" \
  GITBOX_MCP_GITHUB_TOKEN="${E2E_MCP_GITHUB_TOKEN}" \
  SENTRY_AUTH_TOKEN="" \
    pnpm exec next start -p "$1" > "/tmp/e2e-server-$1.log" 2>&1 &
  SERVER_PIDS+=($!)
}

for i in $(seq 0 $((SHARD_COUNT - 1))); do
  start_server "$((BASE_PORT + i))" "http://127.0.0.1:$((POSTGREST_BASE_PORT + i))"
done
start_server "$REAL_AUTH_PORT" "$LOCAL_SUPABASE_URL"

# ─── Step 7: Wait for all servers to be ready ─────────────────
echo "⏳ Waiting for servers to be ready..."
MAX_WAIT=60
for i in $(seq 0 "$SHARD_COUNT"); do
  port=$((BASE_PORT + i))
  elapsed=0
  while ! curl -sf "http://localhost:${port}" > /dev/null 2>&1; do
    sleep 1
    elapsed=$((elapsed + 1))
    if [ "$elapsed" -ge "$MAX_WAIT" ]; then
      echo "❌ Server on port ${port} failed to start within ${MAX_WAIT}s"
      echo "   Log: /tmp/e2e-server-${port}.log"
      tail -20 "/tmp/e2e-server-${port}.log"
      exit 1
    fi
  done
done
echo "✅ All $((SHARD_COUNT + 1)) servers ready"

# ─── Step 8: Run shards in parallel ──────────────────────────
echo ""
echo "🧪 Running ${SHARD_COUNT} E2E shards in parallel..."
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
START_TIME=$(date +%s)

for i in $(seq 1 "$SHARD_COUNT"); do
  port=$((BASE_PORT + i - 1))
  postgrest_port=$((POSTGREST_BASE_PORT + i - 1))

  E2E_PARALLEL_MODE=1 \
  E2E_SHARD_PORT="$port" \
  SHARD_INDEX="$i" \
  APP_ENV=test \
  NEXT_PUBLIC_ENABLE_MSW_MOCK=true \
  NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:${postgrest_port}" \
  NEXT_PUBLIC_SUPABASE_ANON_KEY="${LOCAL_SUPABASE_ANON_KEY}" \
  SUPABASE_SERVICE_ROLE_KEY="${LOCAL_SUPABASE_SERVICE_ROLE_KEY}" \
    bunx --bun playwright test \
      --shard="${i}/${SHARD_COUNT}" \
      --grep-invert "$REAL_AUTH_TAG" \
      ${PW_COMMON_ARGS[@]+"${PW_COMMON_ARGS[@]}"} \
      > "/tmp/e2e-shard-${i}.log" 2>&1 &
  SHARD_PIDS+=($!)
done

# ─── Step 9: Wait for all shards (fail-fast: false) ──────────
SHARD_RESULTS=()
PASSED_COUNT=0
FAILED_COUNT=0
FAILED_LIST=""

for i in $(seq 1 "$SHARD_COUNT"); do
  idx=$((i - 1))
  pid="${SHARD_PIDS[$idx]}"
  if wait "$pid" 2>/dev/null; then
    SHARD_RESULTS+=("pass")
    PASSED_COUNT=$((PASSED_COUNT + 1))
  else
    SHARD_RESULTS+=("fail")
    FAILED_COUNT=$((FAILED_COUNT + 1))
    FAILED_LIST="${FAILED_LIST:+$FAILED_LIST, }$i"
  fi
done

# ─── Step 9b: Specs that need the real Supabase Auth ─────────
# They run against the main stack, which the shards were cloned from and never
# write to. E2E_REAL_AUTH_ONLY picks them in playwright.config.ts, so that
# --grep can narrow them down as it does the specs of the shards.
echo "🔑 Running ${REAL_AUTH_TAG} specs against the main stack..."
if E2E_PARALLEL_MODE=1 \
  E2E_SHARD_PORT="$REAL_AUTH_PORT" \
  E2E_REAL_AUTH_ONLY=1 \
  SHARD_INDEX=real-auth \
  APP_ENV=test \
  NEXT_PUBLIC_ENABLE_MSW_MOCK=true \
  NEXT_PUBLIC_SUPABASE_URL="${LOCAL_SUPABASE_URL}" \
  NEXT_PUBLIC_SUPABASE_ANON_KEY="${LOCAL_SUPABASE_ANON_KEY}" \
  SUPABASE_SERVICE_ROLE_KEY="${LOCAL_SUPABASE_SERVICE_ROLE_KEY}" \
  bunx --bun playwright test \
    --project=logged-in \
    ${PW_COMMON_ARGS[@]+"${PW_COMMON_ARGS[@]}"} \
    > /tmp/e2e-real-auth.log 2>&1; then
  REAL_AUTH_RESULT="pass"
else
  REAL_AUTH_RESULT="fail"
fi

END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

# ─── Step 10: Merge blob reports ───────────────────────────────
echo ""
echo "📊 Merging test reports..."
# Collect all blob report directories into a single flat directory for merging
MERGE_DIR=$(mktemp -d)
for dir in blob-report/shard-*/; do
  if [ -d "$dir" ]; then
    cp "$dir"* "$MERGE_DIR/" 2>/dev/null || true
  fi
done

if [ "$(ls -A "$MERGE_DIR" 2>/dev/null)" ]; then
  pnpm exec playwright merge-reports --reporter html "$MERGE_DIR" 2>/dev/null || true
  echo "✅ Report: playwright-report/index.html"
else
  echo "⚠️  No blob reports to merge"
fi
rm -rf "$MERGE_DIR"

# ─── Step 11: Print summary ──────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "📋 Results (${DURATION}s total)"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

for i in $(seq 1 "$SHARD_COUNT"); do
  idx=$((i - 1))
  result="${SHARD_RESULTS[$idx]}"
  if [ "$result" = "pass" ]; then
    echo "  ✅ Shard ${i}/${SHARD_COUNT}"
  else
    echo "  ❌ Shard ${i}/${SHARD_COUNT} — see /tmp/e2e-shard-${i}.log"
  fi
done

case "$REAL_AUTH_RESULT" in
  pass) echo "  ✅ ${REAL_AUTH_TAG} on the main stack" ;;
  fail)
    echo "  ❌ ${REAL_AUTH_TAG} on the main stack — see /tmp/e2e-real-auth.log"
    # PostgREST v14.17 now and then refuses a token GoTrue has just issued
    # (PostgREST#5196, fixed in v14.18). `supabase link` pins the linked
    # project's version in supabase/.temp/rest-version; CI is not linked and
    # runs the CLI's default, so it does not see this.
    if grep -q 'JWT issued at future' /tmp/e2e-real-auth.log; then
      echo "     PGRST303 \"JWT issued at future\" is PostgREST#5196 (fixed in v14.18)."
      echo "     This stack runs PostgREST $(cat supabase/.temp/rest-version 2>/dev/null || echo '(CLI default)'), set by supabase/.temp/rest-version."
    fi
    ;;
esac

echo ""
echo "  Passed: ${PASSED_COUNT}/${SHARD_COUNT}"
if [ "$FAILED_COUNT" -gt 0 ]; then
  echo "  Failed: ${FAILED_COUNT} (shards: ${FAILED_LIST})"
fi
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Exit with failure if any shard or the real-auth run failed
if [ "$FAILED_COUNT" -gt 0 ] || [ "$REAL_AUTH_RESULT" = "fail" ]; then
  exit 1
fi
