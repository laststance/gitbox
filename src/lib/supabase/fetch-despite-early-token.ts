/** The answer of PostgREST to a token whose time of issue it has not reached. */
const EARLY_TOKEN = { code: 'PGRST303', message: 'JWT issued at future' }

/** Its clock is less than a second behind. */
const WAIT_MS = 1000

/**
 * Sends a request to the database, and once more when it takes the token of the
 * user for one of the future.
 *
 * Supabase Auth hands out a new token about once an hour. A PostgREST before
 * v14.18 can refuse one in the second it was made
 * (https://github.com/PostgREST/postgrest/issues/5196), and the page that
 * follows would lack what it asked for. A refused request has done nothing, so
 * a write is sent again too.
 *
 * Given to the client of {@link createClient} as its `fetch`.
 *
 * @param input - The address of the request.
 * @param init - Its method, headers and body. The body is a string, which can
 *   be sent twice.
 * @returns The answer. The second one, also when it is the same refusal: a
 *   clock that stays wrong is told like any other error.
 * @example
 * createServerClient(url, key, { cookies, global: { fetch: fetchDespiteEarlyToken } })
 */
export async function fetchDespiteEarlyToken(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(input, init)
  if (!(await isAboutEarlyToken(response))) return response
  await new Promise((resolve) => setTimeout(resolve, WAIT_MS))
  return fetch(input, init)
}

/** Reads a copy: the client library reads the answer itself. */
async function isAboutEarlyToken(response: Response): Promise<boolean> {
  if (response.status !== 401) return false
  const body = await response.clone().text()
  // The code alone stands for every claim that is refused, an expired one too
  return body.includes(EARLY_TOKEN.code) && body.includes(EARLY_TOKEN.message)
}
