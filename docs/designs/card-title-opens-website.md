# Plan: The title of a repository card opens the website of the repository

Date: 2026-12-30
Branch: main
Repo: laststance/gitbox
Status: APPROVED

## Goal

The organization name and the repository name on a card work as one link that opens the website of the project in a new tab: `laststance/pandabrew` opens `https://pandabrew.laststance.io/`. A card that should open another address is changed with **Set Website** in its menu.

On production the owner has 30 cards on one board (read on 2026-12-30). 22 have a website on GitHub, all of them `https://`. pandabrew also has a saved link of the type `website`.

## Where the title leads

The first of:

1. the first saved link of the type `website` (the **website link**)
2. the website on GitHub
3. `https://github.com/owner/name`

So every title is a link. Each address passes `toWebsiteUrl` (`src/lib/portfolio/to-website-url.ts`), so `javascript:` and an address with a password are skipped, and the next one counts.

- `findWebsiteLinks(links)` returns the addresses of all links of the type `website`, in their order, as `toWebsiteUrl` writes them. The type is compared without regard to case: an agent can save any text as a type, and the page shows `Website` for both spellings.
- `findWebsiteUrl({ links, websiteUrl })` returns the first of them, else the website on GitHub, else `null`.
- `findDeploymentUrl` is not used for the title. It takes a hosting link first, and on 8 of the 22 cards that is a dashboard.
- Repository Inbox and Project Cockpit use `findWebsiteUrl(repository)` for the link **Website** in the details and for the last step of `findDeploymentUrl`. `PortfolioRepository.websiteUrl` stays the website on GitHub, so a note save in Project Cockpit, and one that is refused, changes both at once.
- The website on GitHub can differ between the pages: the board has it as of the last add or refresh of the card, the other two read the catalog.

## The title

- One `<a target="_blank" rel="noopener noreferrer">` in the `h3`, around both lines, as wide as its text (`w-fit`). The rest of the row belongs to the card.
- It looks as today. Under the pointer the name is underlined. With the focus it has the ring `ring-ring`.
- A tooltip (32rem wide at most, `break-all`) names the address: without `https://`, without the slash when nothing follows it, `http://` stays. `pandabrew.laststance.io`, `github.com/laststance/gitbox`, `http://a.test/docs`. A touch screen shows no tooltip.
- Enter on the card opens the note, as today. Enter on the title opens the address. The title is one more Tab stop.
- The copy of the card during a drag and the Move dialog show the title without a link.

## Click and drag

The title stays a place a card is dragged by. `what-starts-a-drag.spec.ts` lifts a card by it with a mouse and with a finger.

- `mayStartDrag` refuses every press on `a[href]`. It lets a press through on a link with the attribute `data-lifts-card`, which only the title sets: a finger, or the main mouse button without Ctrl, Cmd, Shift or Alt. A key on that link never lifts the card.
- Presses with another button or with one of those keys belong to the link. dnd-kit prevents `contextmenu` from the press on, so Ctrl+click on a Mac would open no menu, and a middle press that slips would lift the card and open a tab.
- The click that follows a lift opens nothing. `onDragStart` of the `DndContext` adds a `click` listener to `window` in the capture phase. It prevents the default of a click on `[data-lifts-card]` whose `detail` is above 0. The next `pointerdown` removes it. It does not end with the drag: after Escape the button can still go up over the title.
- `-webkit-touch-callout: none`, so iOS shows no preview over a lifted card.

Measured on 2026-12-30 in Chromium, on the board and on a small page with React, dnd-kit and the settings of the board's sensors:

| Action on the title                        | Without the listener    | With it       |
| ------------------------------------------ | ----------------------- | ------------- |
| Lift, Escape, release over the title       | a tab opens             | nothing opens |
| The click after that                       | a tab opens             | a tab opens   |
| Drag and drop back in place with a mouse   | nothing opens           | nothing opens |
| Drag, then Enter on the title (`detail` 0) | a tab opens             | a tab opens   |
| Finger rests on the title and lifts, board | nothing opens           | nothing opens |
| The same on the small page                 | card lifts, a tab opens | card lifts    |

On the board the copy of the card lies over the title and takes the click of the finger; on the small page the copy was smaller. The rows with the mouse and the key were the same in WebKit on the small page. Firefox and a finger on iOS Safari were not measured.

## Set Website

In the menu of a card, between Refresh from GitHub and Move to Another Board, with the icon `Globe`. It opens a dialog with one field, **Website**.

- The field holds the first website link, else it is empty. The line above it names where an empty field leads:
  - "Leave empty to use the next Website link: …", when the repository has a second one
  - "Leave empty to use the website on GitHub: …"
  - "Leave empty to open the GitHub page. Refresh from GitHub looks for a website there."
- **Save** with an address replaces that link in its place, or adds one at the end. With an empty field it removes that link. It touches no other link, so nothing the user did not see is deleted.
- What is typed is trimmed and stored as `toWebsiteUrl` writes it. The field, the comparison and the store hold the same form. Save without a change in that form sends nothing and closes the dialog.
- What is wrong stands under the field, which takes the focus: the messages of `projectLinkUrlSchema`, "The address must not contain a user name or password.", and "URL too long (max 2083 characters)" (`MAX_URL_LENGTH`, counted on the stored form). The server checks the same.
- Like the v1 plan dialog (`V1PlanDialog`): Escape and a press outside leave it open while the field differs or a save runs; Cancel and Close close it, but not during a save; password managers stay out of the field; the focus goes back to the card, or to its neighbor when the card is gone; it says so when the card left the board or the website link changed while it was open.
- Every message about a save stands in the dialog, not in a toast. A refusal keeps the text and gives the focus to the field. After 15 seconds without an answer it says that the save could not be confirmed, with **Reload page** in focus. It cannot save again then: nobody knows which website a second Save would replace or remove. When the board shows the sent address later, it says that the website is saved.

### The save

`setWebsite(cardId, shownWebsites, website)` in `project-info.ts`, limited as `projectInfo`. The rule is a pure function that `changeRepositoryMemory` calls with the stored row, so a note, a link or a v1 plan that is saved meanwhile stays:

1. The website links are already what the save would make them: write nothing, answer as stored. A second try after a save without an answer ends here.
2. They are not the ones the dialog knew: refuse with `WEBSITE_CHANGED`. The dialog keeps the text and names the new address, the board is fetched again, and the next Save replaces the new one.
3. Else write the links. `normalizeLinks` reads them first: 12 rows on production still have the form from before the link types. All website links are compared, not only the first: after a removal the next one is the first, and a second try of a removal whose answer was lost would take that one too.

The answer is the list of website links as stored. A `conflict` of `changeRepositoryMemory` is "The website was not saved. Try again."

## Data

- No migration. `repocard_meta_is_display_metadata` (`20261016151000_repocard_meta_display_check.sql`) checks the keys it names and the size of the whole value, 8,192 bytes. It leaves another key alone.
- `repocard.meta.homepage` holds the website on GitHub as `toWebsiteUrl` writes it, 2,048 characters at most. Else the key is left out. It is ASCII in that form, so the longest one fits beside the longest description and topics.
- An add takes it from GitHub's answer, never from the browser: `VerifiedRepository` gets the field, `addRepositoriesRequestSchema` does not.
- `toRepoCardDomain` lists the keys of `meta` it hands on and has to name `homepage`, and only when it is a string: `toWebsiteUrl` throws for a number.
- The bundle of a board has `websiteLinks`, card id → addresses, one entry for each card. `PROJECT_INFO_EMBED` selects `links`; the links themselves stay on the server.
- The browser holds the website links by card (`useServerValuesByCard`) and `meta` in the store. The title joins the two where it is drawn, so Refresh from GitHub, a fetch and Set Website each show at once.
- A save of the note dialog asks for a fetch of the board when the website links are others after it. It compares the ones the server answers with, which hold what another tab saved meanwhile, and the ones that were sent when no answer came.

## The link type Website

- `website` becomes a built-in type: **Website**, icon `Globe`, category Publishing. Its group in Project Cockpit is Product (it was Other). It is not in the group Deployment; `findDeploymentUrl` reaches it through `findWebsiteUrl`.
- The owner has made a type with the same value (`WebSite`). `getUserPresets` and the MCP tool `list_link_presets` leave out a user's type whose value is built in, or both lists name it twice. The row stays. A new one is refused already (`presetValueSchema`).
- With a website link the details of a repository name it twice, as **Website** beside GitHub and in the list of saved links. The list shows what is saved.

## Steps

1. **The rule.** `src/lib/portfolio/find-website-url.ts` with `findWebsiteLinks` and `findWebsiteUrl`; `find-deployment-url.ts` and `RepositoryDetailsPanel.tsx` call it. `src/lib/utils/show-address.ts` writes an address for the tooltip and the dialog.
2. **The website on GitHub.** `homepage` in `VerifiedRepository` and `toVerifiedRepository`, `repositoryFromGitHubPayload`, `metaFromRepository`, the insert of `addRepositoriesToBoardCore`, `RepoCardMeta`, `toRepoCardDomain`.
3. **The website links.** `PROJECT_INFO_EMBED`, `BoardBundleRow`, `BoardBundle` and `remapBoardEmbed`, `CreatedRepoCard`, `FetchedBoardDetails` and `useBoardServerSync`, `BoardPageClient` (`onRepositoriesAdded`, `mergeRestoredValues`, the fetch after a note save), `KanbanBoard`, `SortableColumn`, `ColumnCards`, `RepoCard`. `useWebsiteLinks` in `src/hooks/board/` holds them and sends the save inside `trackBoardWrite`.
4. **The link.** `RepoCardTitle` gets an optional `href`; `ColumnCards` works it out, `RepoCard` and `RestingRepoCard` pass it. `mayStartDrag` gets the exception. `src/lib/utils/ignore-click-after-lift.ts` holds the listener, `KanbanBoard` calls it in `onDragStart`.
5. **The link type.** `link-presets.ts`, `getUserPresets`, `listLinkPresets`.
6. **Set Website.** The rule and its core in `src/lib/actions/website-link-core.ts`, without `'use server'`; the action in `project-info.ts`; `WEBSITE_CHANGED` in `ActionErrorCode`; the action in `browser-callable-actions.test.ts`; `SetWebsiteDialog.tsx` in `src/components/Modals/`, rendered by `KanbanBoard` outside the `DndContext`; the item in `OverflowMenu`, which sets `isDialogOpeningRef`. The props that keep password managers out move from `V1PlanDialog` to a file of their own, and both dialogs take them from there.
7. **Texts.** SPEC.md: 3.2 (the card, its menu), 3.4 (60 built-in types), 3.14 and 3.16 (Deployment), 4.1, the list of E2E specs. CLAUDE.md: how the title leads, the exception in `mayStartDrag`, `meta.homepage`. The description of `add_project_links` and its line in `mcp-guide-content.ts`: the first link of the type `website` is where the title leads, and an address that is saved under another type is not added again. The comment on `list_link_presets` names 55 types; it names no number.
8. **Release.** Check on `http://localhost:3008` as `ryota-murakami`. After the deploy press Refresh from GitHub once in Board options on production: until then a card has no `homepage` and opens GitHub, except pandabrew.

## Tests

**Unit**

- `findWebsiteUrl`: a website link before GitHub; `Website` in another case; `javascript:`, an address with a password and `example.com` without a scheme are skipped for the next one; nothing at all is `null`; a `vercel` link is never the website.
- `findDeploymentUrl` and the view No deployment: a repository with a website link only counts as deployed; a hosting link still comes first.
- `showAddress`: `https://` and `http://`, the last slash, a path, a query.
- Snapshot, add and refresh: `homepage` is stored in the form of `toWebsiteUrl`; an empty text, `javascript:` and more than 2,048 characters leave the key out; a website that was removed on GitHub goes with the next refresh; a `homepage` in the payload of the browser is ignored.
- `toRepoCardDomain`: keeps `homepage`, drops one that is no string.
- `remapBoardEmbed`: website links of an array, of the form from before the link types, and of a card without a memory.
- The rule of the save: replace in place, add at the end, remove, two website links, already stored, `WEBSITE_CHANGED`, no memory yet, the old form of the links, a link with a password in front.
- `mayStartDrag`: main button and finger on the title yes; middle button, Ctrl, Cmd, Shift, Alt and keys no; every other link no.
- `useWebsiteLinks`: stored, refused, changed, no answer in time, late answer; an applied fetch replaces the values.
- `getUserPresets` and `list_link_presets`: `website` once. `link-presets.test.ts`: 60 types.

**Stories, in a browser**

- `SetWebsiteDialog`: each of the three lines above the field; an error under the field and the focus on it; Escape with and without a change; no answer in time; the website link changed; the card left the board.
- `RepoCard`: the title is one link with the name `owner/name`; without `href` it is text.

**E2E** (`e2e/logged-in/card-title-link.spec.ts`; every address is answered by `context.route`, no test asks a host outside)

- A click on the title opens the GitHub page of `card1` in a new tab. After Refresh from GitHub it opens `https://test-repo.dev/`, without a reload.
- Set Website: the title opens the new address without a reload and after one; an empty field brings back the website on GitHub.
- A website link saved in the note dialog shows on the title without a reload.
- A drag by the title with a mouse moves the card and opens no tab.
- A finger that rests on the title lifts the card and opens no tab. A short tap opens one. The finger is on the link, not in the middle of `repo-name`, which is wider.
- Lift by the title, Escape, release over the title: no tab. The next click opens one. The test waits until the copy of the card has left the page before the release. With a wait of 100 ms the copy still covers the title, and the test is green without the listener.
- After a drag, Enter on the title opens a tab.
- A repository that is removed and added again opens its website link at once.

**Existing tests that change**: `board-surfaces.spec.ts` finds the owner by `[data-testid="repo-name"] > span`, which is inside the link now. `board-bundle-db-contract.spec.ts` gets `links`. Fixtures of `BoardInitialData` get `websiteLinks`. `names-that-cannot-break.spec.ts` has to pass as it is.

**By hand**: a finger on the title in iOS Safari (Simulator), the title and the dialog in a light and a dark theme, Compact Mode.

## Done when

- On production, signed in as `ryota-murakami`, a click on `laststance / pandabrew` opens `https://pandabrew.laststance.io/` in a new tab and the board stays.
- After one Refresh from GitHub, 22 titles lead to their website and 8 to their GitHub page.
- A mouse, a finger and Space lift a card as before, and no drag opens a tab.

## Not included

- `Deploy` in Project Cockpit still opens the hosting link first, as SPEC.md says.
- A link of the type `production` (Production URL) does not decide where the title leads. None of the owner's cards has one. Such a repository uses its website on GitHub, or Set Website.
- The names on Repository Inbox, Focus Board and Project Cockpit stay as they are: a press there opens the details.
- No refresh on its own for cards from before the release.
- `add_project_links` keeps its rule for duplicates.
