/**
 * Runs `task` over `items` with at most `concurrency` tasks in flight.
 *
 * Exists so many requests to GitHub neither wait for each other one by one
 * nor all start at once. Called by {@link backfillVerifiedRepositoryIds},
 * {@link refreshBoardMetadataCore}, {@link readOpenWorkCounts} and
 * {@link loadPortfolio}.
 *
 * @param items - Work items, in order.
 * @param concurrency - How many tasks may run at once.
 * @param task - What to do with one item. A task that rejects ends the run.
 * @example
 * await mapWithConcurrency([1, 2, 3], 2, async (item) => { await item })
 */
export async function mapWithConcurrency<Item>(
  items: readonly Item[],
  concurrency: number,
  task: (item: Item) => Promise<void>,
): Promise<void> {
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next
      next += 1
      const item = items[index]
      if (item === undefined) return
      await task(item)
    }
  }
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => worker(),
  )
  await Promise.all(workers)
}
