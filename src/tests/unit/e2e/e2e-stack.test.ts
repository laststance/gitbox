/**
 * Unit Tests: the lock and the Supabase stack of the local E2E tests
 *
 * Every E2E run empties a database. These tests hold two promises: it is never
 * the database of the development stack, and never the one another run is
 * using. The scripts run in a real bash. `supabase`, `curl` and `docker` are
 * stand-ins that write down how they were called.
 *
 * @see scripts/e2e-stack.sh
 */

import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const REPO_ROOT = process.cwd()
const STACK_SCRIPT = join(REPO_ROOT, 'scripts/e2e-stack.sh')

// Each test starts real processes, which takes seconds on a busy machine
vi.setConfig({ testTimeout: 20_000 })

/** Holds the lock file, the stand-ins and the checkout of one test. */
let root = ''
let runs: ChildProcess[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'gitbox-e2e-stack-'))
  runs = []
})

afterEach(() => {
  for (const run of runs) run.kill('SIGKILL')
  rmSync(root, { recursive: true, force: true })
})

describe('the lock of the E2E stack', () => {
  /**
   * Start a script that takes the lock, prints "started" and then does `work`.
   * @param work - Shell commands that stand for the tests.
   * @returns The process, what it printed so far, and a wait for a text.
   */
  function startRun(work: string) {
    const run = spawn(
      'bash',
      [
        '-c',
        `set -euo pipefail; source "${STACK_SCRIPT}"; take_e2e_lock; echo started; ${work}`,
      ],
      { cwd: REPO_ROOT, env: { ...process.env, E2E_STATE_DIR: root } },
    )
    runs.push(run)
    let output = ''
    run.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    return {
      process: run,
      output: () => output,
      waitFor: async (text: string): Promise<void> =>
        expect.poll(() => output, { timeout: 15_000 }).toContain(text),
    }
  }

  test('a second run waits, says where the first one runs, and starts when that has ended', async () => {
    // Arrange
    const first = startRun('read -r _')
    await first.waitFor('started')

    // Act
    const second = startRun('true')
    await second.waitFor('Another E2E run is going on')
    const outputWhileWaiting = second.output()
    first.process.stdin?.end('\n')
    await second.waitFor('started')

    // Assert
    expect(outputWhileWaiting).toContain(
      `pid ${first.process.pid} in ${REPO_ROOT}`,
    )
    expect(outputWhileWaiting).not.toContain('started')
  })

  test('a run that waits leaves the processor to the run it waits for', async () => {
    // Arrange: `times` prints what the shell and its ended children have used
    const first = startRun('read -r _')
    await first.waitFor('started')
    const waiting = startRun('times; echo measured')
    await waiting.waitFor('Another E2E run is going on')

    // Act
    await new Promise((resolve) => setTimeout(resolve, 3000))
    first.process.stdin?.end('\n')
    await waiting.waitFor('measured')

    // Assert: a wait that asks without a pause uses most of the 3 seconds
    expect(sumProcessorSeconds(waiting.output())).toBeLessThan(0.3)
  })

  // Linux waits in the kernel, with `flock`: what a killed script leaves there
  // sleeps until the lock is free, and ends
  test.runIf(process.platform === 'darwin')(
    'a waiting run that was killed stops asking for the lock',
    async () => {
      // Arrange
      const first = startRun('read -r _')
      await first.waitFor('started')
      const killed = startRun('true')
      await killed.waitFor('Another E2E run is going on')
      const waitPid = await vi.waitUntil(() =>
        findChildPid(killed.process.pid ?? 0),
      )

      // Act
      killed.process.kill('SIGKILL')

      // Assert: the first run still has the lock
      await expect
        .poll(() => isRunning(waitPid), { timeout: 10_000 })
        .toBe(false)
      expect(first.process.exitCode).toBeNull()
    },
  )

  test('a run that was killed leaves no lock behind, although its server lives on', async () => {
    // Arrange: a server is started as scripts/e2e-parallel.sh does it
    const killed = startRun('sleep 30 9>&- & echo "server $!"; read -r _')
    await killed.waitFor('server')
    const serverPid = Number(/server (\d+)/.exec(killed.output())?.[1])

    // Act
    killed.process.kill('SIGKILL')
    const next = startRun('true')
    await next.waitFor('started')

    // Assert: `kill -0` succeeds, so the server was alive all the time
    expect(process.kill(serverPid, 0)).toBe(true)
    process.kill(serverPid)
  })

  test('a run keeps the lock while its tests go on, although its script was killed', async () => {
    // Arrange: the stand-in for bunx closes the descriptor, as bunx does
    const killed = startRun(
      'bunx() { bash -c \'echo "tests $$"; exec sleep 30\' 9>&-; }; run_playwright & read -r _',
    )
    await killed.waitFor('tests')
    const testsPid = Number(/tests (\d+)/.exec(killed.output())?.[1])

    // Act
    killed.process.kill('SIGKILL')
    const next = startRun('true')
    await next.waitFor('Another E2E run is going on')
    const outputWhileTestsRun = next.output()
    process.kill(testsPid)
    await next.waitFor('started')

    // Assert
    expect(outputWhileTestsRun).not.toContain('started')
  })
})

describe('the ports of the app under test', () => {
  /**
   * Let a process listen on a port the system picks.
   * @param title - What `ps` shows for it, as Next.js names its server.
   * @returns The process and its port.
   */
  async function listenAs(
    title: string,
  ): Promise<{ server: ChildProcess; port: number }> {
    const server = spawn(
      process.execPath,
      [
        '-e',
        `process.title = ${JSON.stringify(title)}
        const server = require('node:http').createServer()
        server.listen(0, '127.0.0.1', () => console.log(server.address().port))`,
      ],
      { cwd: REPO_ROOT },
    )
    runs.push(server)
    const [port] = (await once(server.stdout, 'data')) as [Buffer]
    return { server, port: Number(port.toString()) }
  }

  /** Run `free_app_ports` for one port, as a run does under the lock. */
  function freePort(port: number): { exitCode: number | null; output: string } {
    const result = spawnSync(
      'bash',
      [
        '-c',
        `set -euo pipefail; source "${STACK_SCRIPT}"; E2E_APP_BASE_PORT=${port}; free_app_ports ${port}`,
      ],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    )
    return { exitCode: result.status, output: result.stdout }
  }

  test('a server that a killed run left behind is stopped', async () => {
    // Arrange
    const { server, port } = await listenAs('next-server (v16.5.3)')
    const stopped = once(server, 'exit')

    // Act
    const result = freePort(port)
    await stopped

    // Assert
    expect(result.exitCode).toBe(0)
    expect(result.output).toContain(
      `Stopping a server that a killed E2E run left behind (pid ${server.pid}, ${REPO_ROOT})`,
    )
  })

  test('another program keeps its port, and the run stops and names it', async () => {
    // Arrange
    const { server, port } = await listenAs('some-other-program')

    // Act
    const result = freePort(port)

    // Assert
    expect(result.exitCode).toBe(1)
    expect(result.output).toContain('another program listens there')
    expect(result.output).toContain(String(server.pid))
    expect(server.exitCode).toBeNull()
  })
})

describe('the database of an E2E run', () => {
  /** Put an executable on the PATH of the script under test. */
  function writeCommand(name: string, body: string): void {
    const file = join(root, 'bin', name)
    writeFileSync(file, `#!/usr/bin/env bash\n${body}\n`)
    chmodSync(file, 0o755)
  }

  /** Run `prepare_e2e_database` once, as both E2E commands do. */
  function prepareDatabase() {
    writeFileSync(join(root, 'calls'), '')
    const result = spawnSync(
      'bash',
      [
        '-c',
        `set -euo pipefail; source "${STACK_SCRIPT}"; prepare_e2e_database`,
      ],
      {
        cwd: join(root, 'checkout'),
        encoding: 'utf8',
        env: {
          ...process.env,
          E2E_STATE_DIR: root,
          PATH: `${join(root, 'bin')}:${process.env.PATH}`,
        },
      },
    )
    return {
      exitCode: result.status,
      output: result.stdout,
      calls: readFileSync(join(root, 'calls'), 'utf8')
        .split('\n')
        .filter(Boolean),
    }
  }

  /**
   * Stand in for the Supabase CLI. It knows whether a stack is up, and writes
   * down the project, the ports and the arguments of every call that changes
   * something.
   * @param answers - `apiPort`: the port `supabase status` names. `reset`:
   *   shell commands for `supabase db reset`.
   */
  function useSupabaseCli({
    apiPort = 24321,
    reset = 'true',
  }: { apiPort?: number; reset?: string } = {}): void {
    writeCommand(
      'supabase',
      `up="${root}/up"
      case "$1" in
        --version) echo 3.8.0; exit ;;
        status)
          [ -f "$up" ] || exit 1
          printf 'ANON_KEY="local"\\nAPI_URL="http://127.0.0.1:${apiPort}"\\n'
          exit ;;
      esac
      echo "$SUPABASE_PROJECT_ID $SUPABASE_API_PORT $SUPABASE_DB_PORT: $*" >> "${root}/calls"
      case "$1" in
        start) touch "$up" ;;
        stop) rm -f "$up" ;;
        db) ${reset} ;;
      esac`,
    )
  }

  const STOP_CALL =
    'gitbox-e2e 24321 24322: stop --project-id gitbox-e2e --no-backup'
  const START_CALL =
    'gitbox-e2e 24321 24322: start --exclude studio,mailpit,logflare,vector,realtime,storage-api,imgproxy,edge-runtime,postgres-meta'
  const RESET_CALL = 'gitbox-e2e 24321 24322: db reset'

  beforeEach(() => {
    mkdirSync(join(root, 'bin'))
    mkdirSync(join(root, 'checkout/supabase'), { recursive: true })
    writeFileSync(
      join(root, 'checkout/supabase/config.toml'),
      'project_id = "gitbox"\n',
    )
    writeCommand('curl', 'exit 0')
    writeCommand('sleep', 'exit 0')
    // The script asks up to sixty times whether the stack answers. The stand-in
    // answers at once or never.
    writeCommand('seq', 'echo 1')
  })

  test('the first run starts a stack of its own, and the next one only resets it', () => {
    // Arrange
    useSupabaseCli()

    // Act
    const firstRun = prepareDatabase()
    const nextRun = prepareDatabase()

    // Assert
    expect(firstRun.exitCode).toBe(0)
    expect(firstRun.calls).toEqual([STOP_CALL, START_CALL])
    expect(nextRun.exitCode).toBe(0)
    expect(nextRun.calls).toEqual([RESET_CALL])
  })

  test('a CLI that answers for the development stack resets nothing', () => {
    // Arrange: the E2E stack was started before
    useSupabaseCli()
    prepareDatabase()
    useSupabaseCli({ apiPort: 54321 })

    // Act
    const run = prepareDatabase()

    // Assert
    expect(run.exitCode).toBe(1)
    expect(run.calls).toEqual([STOP_CALL, START_CALL])
  })

  test('a branch with another config.toml gets a new stack', () => {
    // Arrange
    useSupabaseCli()
    prepareDatabase()
    writeFileSync(
      join(root, 'checkout/supabase/config.toml'),
      'project_id = "gitbox"\n[auth]\njwt_expiry = 60\n',
    )

    // Act
    const run = prepareDatabase()

    // Assert
    expect(run.exitCode).toBe(0)
    expect(run.calls).toEqual([STOP_CALL, START_CALL])
  })

  test('a broken migration stops the run and shows the error', () => {
    // Arrange
    useSupabaseCli()
    prepareDatabase()
    useSupabaseCli({
      reset: 'echo \'ERROR: relation "bord" does not exist\'; exit 1',
    })

    // Act
    const run = prepareDatabase()

    // Assert
    expect(run.exitCode).toBe(1)
    expect(run.output).toContain('ERROR: relation "bord" does not exist')
    expect(run.output).toContain(
      'Database reset failed. Not starting the tests from a partial seed.',
    )
    expect(run.calls).toEqual([RESET_CALL])
  })

  test('a reset that ends without a database error is answered with a new stack', () => {
    // Arrange
    useSupabaseCli()
    prepareDatabase()
    useSupabaseCli({
      reset: "echo 'Error status 502: Bad Gateway'; exit 1",
    })

    // Act
    const run = prepareDatabase()

    // Assert
    expect(run.exitCode).toBe(0)
    expect(run.calls).toEqual([RESET_CALL, STOP_CALL, START_CALL])
  })

  test('a stack that never answers stops the run', () => {
    // Arrange
    useSupabaseCli()
    writeCommand('curl', 'exit 7')

    // Act
    const run = prepareDatabase()

    // Assert
    expect(run.exitCode).toBe(1)
    expect(run.output).toContain(
      'The Supabase stack of the E2E tests does not answer on http://127.0.0.1:24321',
    )
  })
})

describe('the addresses of an E2E run', () => {
  const script = readFileSync(STACK_SCRIPT, 'utf8')

  /** Every number that follows `port = ` or `_port = ` in the config. */
  const developmentPorts = [
    ...readFileSync(join(REPO_ROOT, 'supabase/config.toml'), 'utf8').matchAll(
      /^(?:\w+_)?port = (\d+)$/gm,
    ),
  ].map(([, port]) => Number(port))

  test('no port belongs to the development stack or to the app a developer uses', () => {
    // Act: the ports of twelve shards and of the @real-auth server
    const ports = [...script.matchAll(/^E2E_\w*PORT=(\d+)$/gm)].map(
      ([, port]) => Number(port),
    )

    // Assert
    expect(ports).toEqual([24321, 24322, 24320, 24400, 3108])
    expect(developmentPorts).toContain(54321)
    expect(developmentPorts).toContain(54322)
    expect(developmentPorts.filter((port) => port < 49152)).toEqual([8083])
  })

  test('the specs and the Playwright config fall back to the E2E stack, not to the development stack', () => {
    // Act
    const helper = readFileSync(
      join(REPO_ROOT, 'e2e/helpers/supabase-url.ts'),
      'utf8',
    )
    const config = readFileSync(join(REPO_ROOT, 'playwright.config.ts'), 'utf8')

    // Assert
    expect(helper).toContain(
      "process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:24321'",
    )
    expect(config).toContain("process.env.E2E_SHARD_PORT || '3108'")
  })
})

/**
 * Adds up what the bash command `times` printed.
 *
 * @param output - Output with lines such as `0m0.004s 0m0.007s`: user and
 * system time, first of the shell, then of its children.
 * @returns The seconds of processor time.
 * @example
 * sumProcessorSeconds('0m0.100s 0m0.050s\n0m1.000s 0m0.250s') // => 1.4
 */
function sumProcessorSeconds(output: string): number {
  return Array.from(output.matchAll(/(\d+)m([\d.]+)s/g)).reduce(
    (sum, [, minutes, seconds]) => sum + Number(minutes) * 60 + Number(seconds),
    0,
  )
}

/**
 * Finds a process that another one has started.
 *
 * @param parentPid - The process that started it.
 * @returns The number of its first child, or 0 when it has none.
 * @example
 * findChildPid(4711) // => 4712
 */
function findChildPid(parentPid: number): number {
  const { stdout } = spawnSync('pgrep', ['-P', String(parentPid)], {
    encoding: 'utf8',
  })

  return Number(stdout.split('\n')[0])
}

/**
 * Says whether a process is there. Signal 0 only asks.
 *
 * @param pid - The number of the process.
 * @returns `false` once it has ended.
 * @example
 * isRunning(process.pid) // => true
 */
function isRunning(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}
