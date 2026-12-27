import { test } from '@playwright/test'

/**
 * Sends one HTTP request from the test runner to the app under test.
 *
 * Why it exists: Playwright's own requests (`request`, `page.request`) read
 * the answer through `node:http`. The test runner runs on Bun, and on 1.3.10
 * the end of a streamed body sometimes never arrived: the answer was `200 OK`
 * within 40 ms and the test then waited until it timed out (#362). On 1.5.0
 * that was not seen in 2,400 requests (#405). Bun's own `fetch` does not go
 * through `node:http`, so it does not depend on the version.
 *
 * Specs and helpers that need an answer without a browser page call this.
 * It sends no cookies of its own.
 *
 * @param path - Path of the page or endpoint, resolved against `baseURL`.
 * @param init - Method, headers and body, as `fetch` takes them.
 * @returns The answer, its body not read yet.
 * @throws When the server does not answer.
 *
 * @example
 * const response = await serverFetch('/api/mcp', { method: 'POST', body })
 */
export async function serverFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(new URL(path, test.info().project.use.baseURL), init)
}
