#!/usr/bin/env bash
#
# The Supabase stack of the local E2E tests, and the lock around it
#
# `pnpm e2e` (scripts/e2e.sh) and `pnpm e2e:parallel` (scripts/e2e-parallel.sh)
# source this file. They empty their database before every run, so they have a
# stack of their own, `gitbox-e2e`. The development stack `gitbox` (54321,
# 54322) and the app on port 3008 are never touched: sessions, boards and cards
# there outlive every run, and a run can go on while someone uses the app.
#
# All checkouts of this machine share the one E2E stack. A run takes a lock
# first, and a second run waits until the first has ended.
#
# CI does not use this file. Each job there has a machine and a stack of its own
# (.github/workflows/e2e.yml).
#
# Usage:
#   source scripts/e2e-stack.sh     # from the root of the repository
#   bash scripts/e2e-stack.sh stop  # pnpm e2e:stop, gives the memory back
#

# ─── Names and ports ──────────────────────────────────────────
# All ports are below 32768. Above it Linux (32768-60999) and macOS
# (49152-65535) give any program a port for an outgoing connection, and a
# program that got one of ours made a run fail.
# e2e/helpers/supabase-url.ts and playwright.config.ts name two of them again.
E2E_PROJECT_ID="gitbox-e2e"
E2E_API_PORT=24321
E2E_DB_PORT=24322
E2E_SHADOW_PORT=24320
# One for each shard of e2e:parallel: 24400, 24401, ...
# shellcheck disable=SC2034 # read by the scripts that source this file
E2E_POSTGREST_BASE_PORT=24400
# The Next.js servers: 3108, 3109, ...
E2E_APP_BASE_PORT=3108

E2E_SUPABASE_URL="http://127.0.0.1:${E2E_API_PORT}"
E2E_SITE_URL="http://localhost:${E2E_APP_BASE_PORT}"

# The tests use the database, the REST API, Auth and the gateway before them.
# The same list as in .github/workflows/e2e.yml.
E2E_UNUSED_SERVICES="studio,mailpit,logflare,vector,realtime,storage-api,imgproxy,edge-runtime,postgres-meta"

# The lock, what the stack was started with, and the logs of the runs. A fixed
# folder, because every checkout has to find the same lock.
E2E_STATE_DIR="${E2E_STATE_DIR:-/tmp/gitbox-e2e}"

# ─── Lock ─────────────────────────────────────────────────────
# Lock file descriptor 9 of this shell. The kernel keeps the lock while the
# shell, or a child that has the descriptor open, is alive, and drops it when
# they are gone, also after `kill -9`. So there is no lock file to clean up.
# lock_descriptor_9 try|wait
lock_descriptor_9() {
  if command -v flock > /dev/null 2>&1; then
    if [ "$1" = "try" ]; then flock -n 9; else flock 9; fi
  elif [ "$1" = "try" ]; then
    lockf -s -t 0 9
  else
    # Not `lockf -s 9`: without -t it asks for the lock without a pause, and
    # each waiting run kept a processor core busy that the tests need
    until lockf -s -t 0 9; do
      # 75: another process has the lock. Any other answer is an error.
      [ $? -eq 75 ] || return 1
      # $$ is the script, also in a background shell. Stop when it was killed.
      kill -0 $$ 2> /dev/null || return 1
      sleep 1
    done
  fi
}

# Take the lock, or wait for the run that holds it. Call it once, before
# anything that touches the stack or the ports. A child that outlives the
# script (a server) is started with `9>&-`, or it keeps the lock.
take_e2e_lock() {
  mkdir -p "$E2E_STATE_DIR"
  exec 9>> "${E2E_STATE_DIR}/lock"
  if ! lock_descriptor_9 try; then
    echo "⏳ Another E2E run is going on: $(cat "${E2E_STATE_DIR}/lock")."
    echo "   This one starts when it has ended."
    # In the background, so that Ctrl-C and kill reach this script at once
    lock_descriptor_9 wait &
    wait $! || { echo "❌ Could not lock ${E2E_STATE_DIR}/lock"; return 1; }
  fi
  echo "pid $$ in ${PWD}, since $(date '+%H:%M:%S')" > "${E2E_STATE_DIR}/lock"
  # playwright.config.ts refuses a local run without it
  export E2E_LOCK_HELD=1
}

# Run Playwright, and keep the lock until it ends, also when the script that
# started it is killed: the tests write to the database until then. `bunx`
# closes the descriptors it inherits, so the shell that waits for it holds the
# lock. That shell is one of its own when this is started in the background:
# run_playwright <arguments> &
run_playwright() {
  bunx --bun playwright test "$@"
  # Without a command after it, bash would turn itself into bunx
  return $?
}

# Stop a process and everything it started
stop_process_tree() {
  local child
  for child in $(pgrep -P "$1"); do
    stop_process_tree "$child"
  done
  kill "$1" 2> /dev/null || true
}

# ─── Ports ────────────────────────────────────────────────────
# The processes that listen on a range of ports, one number on a line. Not
# lsof on Linux: it leaves out a process whose name has an open parenthesis, and
# the kernel cuts "next-server (v16.5.3)" after 15 characters.
# listening_pids <first port> <last port>
listening_pids() {
  if [ -d /proc/self ]; then
    ss -H -ltnp "( sport >= :$1 and sport <= :$2 )" | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u
  else
    lsof -nP -t -iTCP:"$1-$2" -sTCP:LISTEN 2> /dev/null
  fi
}

# working_folder <pid>
working_folder() {
  if [ -d /proc/self ]; then
    readlink "/proc/$1/cwd"
  else
    lsof -a -p "$1" -d cwd -Fn 2> /dev/null | sed -n 's/^n//p'
  fi
}

# Free the ports of the Next.js servers, under the lock. No other run is going
# on, so a Next.js server of this repository was left behind by a killed one.
# Any other program keeps its port, and the run stops here and names it: a
# shard would test that program instead.
# free_app_ports <last port>
free_app_ports() {
  local first="$E2E_APP_BASE_PORT" last="$1"
  local repository pid folder command
  if [ -d /proc/self ] && ! command -v ss > /dev/null 2>&1; then
    echo "❌ The E2E tests need ss (package iproute2), to see who listens on their ports."
    return 1
  fi
  repository=$(git rev-parse --path-format=absolute --git-common-dir)

  for pid in $(listening_pids "$first" "$last"); do
    folder=$(working_folder "$pid" || true)
    command=$(ps -o command= -p "$pid" || true)
    # A folder that is gone was a worktree, removed after its run was killed
    if [[ "$command" != next* ]] || {
      [ -d "$folder" ] &&
        [ "$(git -C "$folder" rev-parse --path-format=absolute --git-common-dir 2> /dev/null)" != "$repository" ]
    }; then
      echo "❌ The E2E tests need the ports ${first}-${last}, and another program listens there:"
      echo "   pid ${pid}: ${command}"
      return 1
    fi
    echo "🧹 Stopping a server that a killed E2E run left behind (pid ${pid}, ${folder})"
    kill "$pid" 2> /dev/null || true
  done

  for _ in $(seq 1 20); do
    [ -z "$(listening_pids "$first" "$last")" ] && return 0
    sleep 0.5
  done
  echo "❌ A server on the ports ${first}-${last} did not stop within 10 seconds"
  return 1
}

# ─── Stack ────────────────────────────────────────────────────
# The Supabase CLI, pointed at the E2E stack. The variables win over
# supabase/config.toml, so both stacks share one configuration. GitHub sign-in
# is not part of the tests, so supabase/.env is not needed either.
e2e_supabase() {
  (
    cd supabase &&
      SUPABASE_PROJECT_ID="$E2E_PROJECT_ID" \
      SUPABASE_API_PORT="$E2E_API_PORT" \
      SUPABASE_DB_PORT="$E2E_DB_PORT" \
      SUPABASE_DB_SHADOW_PORT="$E2E_SHADOW_PORT" \
      SUPABASE_AUTH_SITE_URL="$E2E_SITE_URL" \
        supabase "$@"
  )
}

# Whether the E2E stack is up and answers. The answer of the CLI names the
# address: a CLI that ignores the variables above would name the development
# stack, which must never be reset from here.
is_e2e_stack_up() {
  local status key
  status=$(e2e_supabase status -o env 2> /dev/null) || return 1
  [[ "$status" == *"API_URL=\"${E2E_SUPABASE_URL}\""* ]] || return 1
  key=$(sed -n 's/^ANON_KEY="\(.*\)"$/\1/p' <<< "$status")
  curl -sf --max-time 5 "${E2E_SUPABASE_URL}/rest/v1/" -H "apikey: ${key}" > /dev/null 2>&1 &&
    curl -sf --max-time 5 "${E2E_SUPABASE_URL}/auth/v1/health" -H "apikey: ${key}" > /dev/null 2>&1
}

# What a running stack was started with. A reset does not read config.toml
# again, and the stack is shared by all branches.
stack_fingerprint() {
  { cat supabase/config.toml; supabase --version 2> /dev/null; } | cksum
}

# Throw the E2E stack away and start a new one. A new database gets the
# migrations and the seed from `supabase start`.
start_new_e2e_stack() {
  local output
  echo "🚀 Starting the Supabase stack of the E2E tests (${E2E_SUPABASE_URL})..."
  rm -f "${E2E_STATE_DIR}/stack"
  # --project-id also here: without a backup, the wrong stack must not go
  e2e_supabase stop --project-id "$E2E_PROJECT_ID" --no-backup > /dev/null 2>&1 || true
  if ! output=$(e2e_supabase start --exclude "$E2E_UNUSED_SERVICES" 2>&1); then
    echo "$output" | tail -20
    echo "❌ The Supabase stack of the E2E tests did not start. The lines above say why."
    return 1
  fi
}

# Bring the database of the E2E stack to the migrations and the seed of this
# checkout, and wait until it answers. Under the lock.
prepare_e2e_database() {
  local fingerprint output
  fingerprint=$(stack_fingerprint)

  if is_e2e_stack_up && [ "$(cat "${E2E_STATE_DIR}/stack" 2> /dev/null)" = "$fingerprint" ]; then
    echo "🔄 Resetting the E2E database..."
    if ! output=$(e2e_supabase db reset 2>&1); then
      echo "$output" | tail -20
      # A migration or the seed is wrong, and a new stack would say the same.
      # Shards cloned from half a seed make a test pass because a fixture is
      # missing.
      if [[ "$output" == *ERROR:* ]]; then
        echo "❌ Database reset failed. Not starting the tests from a partial seed."
        return 1
      fi
      echo "⚠️  The reset ended without a database error. Starting a new stack instead."
      start_new_e2e_stack || return 1
    fi
  else
    start_new_e2e_stack || return 1
  fi

  for _ in $(seq 1 60); do
    if is_e2e_stack_up; then
      echo "$fingerprint" > "${E2E_STATE_DIR}/stack"
      echo "✅ The E2E database is ready"
      return 0
    fi
    sleep 0.5
  done
  echo "❌ The Supabase stack of the E2E tests does not answer on ${E2E_SUPABASE_URL}"
  return 1
}

# ─── Run directly ─────────────────────────────────────────────
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  set -euo pipefail
  cd "$(dirname "$0")/.."
  if [ "${1:-}" != "stop" ]; then
    echo "Usage: $0 stop"
    exit 1
  fi
  take_e2e_lock
  # What a killed run left behind goes too: its servers, twelve by default and
  # one for @real-auth, and its shards
  free_app_ports "$((E2E_APP_BASE_PORT + 12))" || true
  bash scripts/e2e-setup-databases.sh cleanup
  rm -f "${E2E_STATE_DIR}/stack"
  e2e_supabase stop --project-id "$E2E_PROJECT_ID" --no-backup
fi
