/**
 * Unit Tests: open saves
 *
 * The browser asks before it leaves the document while a save has no answer,
 * and at no other time. A page that leaves by itself waits for the saves.
 *
 * @see src/lib/utils/open-saves.ts
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { settleSave, waitForOpenSaves } from '@/lib/utils/open-saves'

/** Whether the browser would ask the user now. */
function doesBrowserAsk(): boolean {
  const leaving = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(leaving)
  return leaving.defaultPrevented
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(async () => {
  // No save of one test is open in the next one
  await vi.advanceTimersByTimeAsync(15_000)
  vi.useRealTimers()
})

test('the browser asks until the last of two saves was answered', async () => {
  // Arrange
  const first = Promise.withResolvers<string>()
  const second = Promise.withResolvers<string>()
  expect(doesBrowserAsk()).toBe(false)

  // Act and assert
  const outcome = settleSave(first.promise)
  void settleSave(second.promise)
  expect(doesBrowserAsk()).toBe(true)

  first.resolve('stored')
  await expect(outcome).resolves.toEqual({
    status: 'answered',
    answer: 'stored',
  })
  expect(doesBrowserAsk()).toBe(true)

  second.resolve('stored')
  await vi.advanceTimersByTimeAsync(0)
  expect(doesBrowserAsk()).toBe(false)
})

test('a save whose connection broke off is not asked about', async () => {
  // Act
  const outcome = await settleSave(Promise.reject(new Error('Failed to fetch')))

  // Assert
  expect(outcome.status).toBe('failed')
  expect(doesBrowserAsk()).toBe(false)
})

test('after 15 seconds without an answer the browser asks no more: the page has said so', async () => {
  // Arrange
  void settleSave(new Promise(() => undefined))

  // Act and assert
  await vi.advanceTimersByTimeAsync(14_999)
  expect(doesBrowserAsk()).toBe(true)
  await vi.advanceTimersByTimeAsync(1)
  expect(doesBrowserAsk()).toBe(false)
})

test('a page that leaves by itself waits for a save that starts meanwhile too, and nobody is asked then', async () => {
  // Arrange
  const first = Promise.withResolvers<void>()
  const undo = Promise.withResolvers<void>()
  let doesItAskWhenLeaving: boolean | 'waiting' = 'waiting'
  void settleSave(first.promise)
  void waitForOpenSaves().then(() => {
    doesItAskWhenLeaving = doesBrowserAsk()
  })

  // Act and assert
  void settleSave(undo.promise)
  first.resolve()
  await vi.advanceTimersByTimeAsync(0)
  expect(doesItAskWhenLeaving).toBe('waiting')

  undo.resolve()
  await vi.advanceTimersByTimeAsync(0)
  expect(doesItAskWhenLeaving).toBe(false)
})
