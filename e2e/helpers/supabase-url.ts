/**
 * The Supabase stack a spec talks to directly.
 *
 * `scripts/e2e.sh`, `scripts/e2e-parallel.sh` (the proxy of the shard) and CI
 * name it in `NEXT_PUBLIC_SUPABASE_URL`. Without that variable it is the stack
 * of the E2E tests (`E2E_API_PORT` in `scripts/e2e-stack.sh`), never the
 * development stack on 54321: the helpers write and delete rows.
 */
export const E2E_SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:24321'
