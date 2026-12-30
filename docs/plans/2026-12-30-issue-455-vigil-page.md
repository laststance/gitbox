# Vigil: a page for the repositories that need attention (#455)

Issue #455 holds the full request: screen, rules, points, queries, acceptance criteria. This plan says how it is built and settles what the issue leaves open. Where the two differ, this plan is right.

## Result

`/vigil` lists the repositories of the signed-in user that need a look, in five lanes, and the rest as quiet. Live data from GitHub, every owner, no storage, no migration.

## What the issue leaves open

Measured on 2026-12-30 with the 224 repositories of the real account that are neither archived nor forks.

| Case                                                                                                       | Seen                       | Decision                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A repository without any commit. GitHub sets `pushedAt` to the day it was made                             | 4, one of them 19 days old | Nothing to judge: `pushedDaysAgo` is `null`, so it is quiet. By the letter it would be CI blind and "Looks maintained"                                  |
| `history` is not in the order of `committedDate`                                                           | 1                          | The last real commit and the oldest read commit are found by date, not by position                                                                      |
| Check suites are not in the order of `createdAt`                                                           | 1                          | The newest run of a workflow is found by date                                                                                                           |
| More than 100 commits in the window, none of those read is real                                            | 13 have more than 100      | The lane matches, and the reason says `none of the last 100 commits is real`, not `no real commit in 13 weeks`                                          |
| GitHub calls the checks failed, and no check that was read has failed (cancelled, or beyond the first 100) | 0                          | Build red with the reason `CI failing`, never "0 of 4 checks failing"                                                                                   |
| Two failed checks of one name                                                                              | 0                          | Counted twice, named once: `2 of 9 checks failing: build`                                                                                               |
| "In the last 21 days" at exactly 21 days                                                                   |                            | Less than 21 full days, as "No push in 90 days" of `health.ts` begins at 90. Else a repository whose push is its last real commit would match on day 21 |
| A sweep's headline used again on another day                                                               |                            | Only the commits inside the 10 minutes are left out                                                                                                     |
| A real commit less than a day old                                                                          |                            | `<1d ago`: the facts hold full days, `<1h ago` would be wrong                                                                                           |
| Commits with a date in the future                                                                          | 0                          | Count as 0 days old                                                                                                                                     |
| No repository at all                                                                                       |                            | One sentence in place of the lanes, as in Repository Inbox                                                                                              |
| An empty lane that a repository in a lane above matches too                                                |                            | It says that the repository is listed above. "Nobody is waiting on a reply" would be wrong                                                              |
| A lane needs two answers (CI blind: checks and the last push) and one is missing                           |                            | The lane is not claimed. The repository is in the line about missing answers, unless another lane has it                                                |
| The page is sent again and the new answer is on its way                                                    |                            | The old lanes stay. A repository only the new answer knows is not called missing                                                                        |

## Decisions of the build

- `isBot` stays in `default-branches.ts`, which reads cookies through Axios and cannot go to the browser. So the rules for commits live in a file of their own for the server, and `vigil.ts` holds what the browser needs: types, lanes, reasons, order.
- `checks` holds `ci: Ci` in place of `hasCi` and `isRollupFailing`: the type and the words the other pages use, and the mark of a row can tell pending from passing.
- `commits` gets `hasUnreadCommits`, for the reason above.
- `readVigilFacts` returns an entry for every repository it was asked about. What GitHub did not answer is `unavailable` in it.
- Each of the three first queries fills one part, so any failed path makes that part `unavailable`.
- `load-vigil.ts` sends the browser the repositories of the page only, without forks and archived ones.
- The replies are asked for after all open work has arrived, so never more than 27 new requests are on their way at once.
- One ref around all lanes and the quiet list: `row-focus.ts` and the keys then see every row in the order of the page.
- After a new stage the focus goes to the row at the old position when the repository has left its lane, also when the quiet list is open and shows it further down.
- `E` while the focus is on a quiet row puts it on the button of the list.

## Steps

1. **Rules.** `src/lib/portfolio/vigil.ts` (types, `VIGIL_LANES`, `isOnVigil`, `matchVigilLanes`, `buildVigilLanes`), `src/lib/portfolio/vigil-commits.ts` (sweeps, real commits, 13 weeks), `health.ts` (export `SET_ASIDE_STAGES`, `describeDaysAgo`), `default-branches.ts` (export `isBot`, `toCi`). Unit tests at every limit.
2. **GitHub.** `read-repository-nodes.ts` (`variables`), `src/lib/github/vigil-facts.ts` (four queries). Unit tests with the answers GitHub gives.
3. **Loading.** `load-portfolio.ts` (`nodeIdById`), `load-vigil.ts`, `useArrived.ts` out of `usePortfolio.ts`.
4. **Check of the rules** against the raw answers of the real account, outside the repository: the counts of the issue, or the reason for each difference.
5. **Page.** `src/app/vigil/{page,loading,error,layout}.tsx`; `VigilPage`, `VigilHeader`, `VigilLane`, `VigilRow`, `VigilRowSkeletons`, `VigilSection` (the part in the details), `WeekBand`, `useVigilKeys`; `RepositoryDetailsPanel` takes the part as an optional prop. Story, `vigil-contrast.test.ts`.
6. **Navigation, last.** `routes.ts`, `Sidebar.tsx`, `CommandPalette.tsx`, `ShortcutsHelp.tsx`, `has-navigation-shortcuts.ts`.
7. **Browser tests.** Mock answers and the scenarios `vigil-lanes` and `vigil-unanswered`; `vigil.spec.ts`; the specs that list pages.
8. **Documents.** SPEC.md 3.17 with 1, 4.2 and 5.1, CLAUDE.md, README.md.

## Tests for the cases above

| Case                                                                                                                                | Where                                          |
| ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Limits 21, 90 and 2 days, first lane wins, `Also`, order by points, set-aside stages                                                | `vigil.test.ts`                                |
| Missing parts: another lane keeps the repository, else it is counted as unanswered and never quiet                                  | `vigil.test.ts`, `vigil.spec.ts`               |
| Checks that failed without a name, two of one name, three names                                                                     | `vigil.test.ts`                                |
| No commit at all, dates out of order, more than 100 commits, a date in the future                                                   | `vigil-commits.test.ts`, `vigil-facts.test.ts` |
| Bot, chore, sweep, the same headline on another day                                                                                 | `vigil-commits.test.ts`                        |
| Newest run of a workflow, a run that is still going, `null` with and without an error, replies for outsiders only, a failed request | `vigil-facts.test.ts`                          |
| Weeks drawn at 3:1 and texts at 4.5:1 in every theme                                                                                | `vigil-contrast.test.ts`                       |
| Keys, focus after a new stage and after Escape, 375px, a name of 100 letters                                                        | `vigil.spec.ts`, `VigilPage.stories.tsx`       |

## Not included

What the issue lists under "Out of Scope". Also no second read for repositories with more than 100 commits in the window, and no notice for an address that names a fork or an archived repository.

## Undo

Revert the pull request. Nothing is stored.
