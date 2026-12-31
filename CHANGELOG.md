# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.7.60.2] - 2026-12-31

### Fixed

- Stages, priorities, next actions and notes you change one after another are no longer lost in silence when you reload or close the page before they are saved. The browser asks first, and what you changed is saved when you stay. When GitBox renews its access to GitHub, it waits for them first.

## [0.7.60.1] - 2026-12-31

### Fixed

- Repository Inbox, Focus Board, Project Cockpit and Vigil no longer ask you to sign in while you are signed in. When GitHub has ended GitBox's access, for example after sign-ins on other browsers, the page renews it by itself and comes back to where you were.

## [0.7.60.0] - 2026-12-31

### Fixed

- A lost connection no longer takes your boards off the page. When a star, a rename, a delete or a board setting could not be sent, the page and what you typed stay, and a message says so.
- After an account is deleted, GitBox no longer says that the deletion failed.
- Sign Out says so when it failed.
- In a note, the menu that `/` opens can be used with a mouse and a finger, and scrolls.
- What you type after choosing a quote in a note is in the quote, and no longer in the line above it.
- ⌘K no longer opens the command palette over an open dialog, where it could not be used and Escape closed both.
- After Rename or Delete on your boards the keyboard goes on where you were.
- On a phone, the field for a link no longer pushes the text of a note aside, and the list of a repository's boards reads as one sentence.

## [0.7.59.0] - 2026-12-31

### Changed

- The privacy policy, the terms and the MCP guide have shorter lines, so they are easier to read.
- On a phone the three tabs of Board Settings stand on one line, and Keyboard Shortcuts has room for what each key does.
- "Drop here to insert" can be read when a column is dragged over its own place.

### Fixed

- The buttons for a bulleted and a numbered list in a note work with the keyboard, and the note has the focus after them.
- A screen reader reads the name of a board as its title, and finds the menu, Comment and Note on a card.

## [0.7.58.0] - 2026-12-31

### Changed

- The privacy policy and the terms have the colors of your theme.
- Every control shows the same ring when you reach it with the keyboard: 2px, in the color of the ring. Some had 1px, 3px or another color.
- The page behind the command palette, and behind the sidebar on a phone, is as dark as behind every dialog, and no longer blurred.
- Small text that was hard to read has its full color: the line below the buttons of the landing page, the placeholder of a note, an empty slot for a column. The address of a link that was just saved is a darker green in the light themes.
- On a phone the sign-in has a margin, and the buttons of a note stand below each other as in every other dialog.
- The headings in Board Settings are smaller than the title of the dialog.

### Fixed

- The preset you choose for a new board is no longer darker than the others in a dark theme.
- The buttons above a note have names, so a screen reader says what they do.

## [0.7.57.0] - 2026-12-31

### Fixed

- **?** can be typed in a note. It opened the keyboard shortcuts and was missing from the text. **⌘K** in a note is Link again, and no longer opens the command palette. **Escape** in the field of that link, or in the menu that / opens, closes that and not the whole note.
- The menus of the note editor offer the blocks it can make. Toggle, Callout, Table of contents, 3 columns, Equation, Date, Image and Embed became an empty paragraph, and are gone. The empty line a block was asked for in goes with it.
- A board stands where its skeleton stood: the columns no longer move down when it arrives.
- When the connection breaks while the order of your boards is saved, the boards go back to where they were and a notice says so.
- Add Repositories shows **Saved: …** for a repository that was renamed on GitHub while it was on no board, and no longer for another one that took its old name.
- A page that is opened in the second the sign-in is renewed no longer misses your settings.

## [0.7.56.0] - 2026-12-30

### Changed

- GitBox asks GitHub, Sentry and its own server with `fetch` in place of Axios. The browser loads about 21 KB less.
- When GitHub gives no answer, Add Repositories says "GitHub API error: network failure" in place of a code such as `ECONNABORTED`.
- AI agents: an answer of the sign-in server that cannot be read counts as no answer. The agent is not told to sign in again.

## [0.7.55.0] - 2026-12-30

### Added

- **Onboarding** on Repository Inbox, Focus Board, Project Cockpit, Vigil and Boards: a blue dot beside the title plays a few steps on the page with mock repositories. Give one a stage, press Start, open the details, try the star. Nothing is saved, and your own page is there again afterwards with its view, search and selection.
- Nothing starts by itself. The dot goes once you have seen the last step, in every browser of your account. It needs no GitHub sign-in and no board.
- **Settings** has a switch for each onboarding: it brings the dot back, or hides it.

## [0.7.54.0] - 2026-12-30

### Added

- **Repositories on Several Boards** in the settings: turn it on, and a repository can be on more than one board. Add Repositories then offers those of your other boards too, each with the names of its boards. The note, the links, the comment and the v1 plan are the same on every board; column and place are each card's own. It is off at first, and turning it off again keeps the cards you have.
- **Move to Another Board** shows a board that has the repository already, and says so in place of an error.
- The details of a repository on Repository Inbox, Focus Board, Project Cockpit and Vigil lead to its card on each board, and a search finds it by any of their names.
- AI agents: `move_card` takes `from_board`, and `get_project_info` and `list_v1_queue` answer the card of each board.

### Fixed

- The shortcuts do not name **Enter** for a card on Vigil when that page is turned off.

## [0.7.53.0] - 2026-12-30

### Added

- **Settings** has a switch for each page of the sidebar: Repository Inbox, Focus Board, Project Cockpit, Vigil, Boards and Favorites. Turn off what you do not use, and its links are gone from the sidebar, the command palette, the menu of a card and the other pages.
- The address of a page that is off says so and leads to the settings. What you saved is kept, and is there again with the page.
- Without **Boards** only the link goes: the logo, `G` `B` and the end of a sign-in still lead there. Without **Favorites** the star on a board goes too.
- The switches are saved for your account, so another browser shows the same.

### Changed

- The text of Compact Mode says that it holds for this browser only.

## [0.7.52.0] - 2026-12-30

### Added

- The page links of the sidebar, Repository Inbox to Favorites, can be put into an order of your own. Drag one with the mouse, or rest a finger on it for a moment. With the keyboard, `Space` picks a link up, the arrow keys move it, and `Space` drops it.
- It works in the open sidebar, in the icon rail and on a phone. A click opens the page as before.
- The order is kept in this browser. A page that is added later stands behind the one it follows by default.

## [0.7.51.0] - 2026-12-30

### Added

- **Vigil** (`/vigil`), in the sidebar and in the command palette: the repositories that need a look, and why. Five lanes: Build red, Someone is waiting, Automation broken, CI blind, and Looks maintained — isn't. Forks and repositories archived on GitHub are left out.
- Each row shows the last 13 weeks: where somebody worked, and where only bots did.
- The details name every lane a repository is in. There you can give it a stage: `Someday`, `Paused`, `Done` and `Archived` take it off the lanes.
- `J` and `K` go from row to row, `Enter` opens the details, `E` shows the quiet repositories.
- When GitHub leaves an answer out, the page says for how many repositories, and calls none of them quiet.

## [0.7.50.0] - 2026-12-30

### Fixed

- **Refresh from GitHub** says when your sign-in with GitHub has expired, and **Sign in again** brings you back to the board. Before, it said "No card could be read from GitHub."
- With an expired sign-in the refresh of a board stops at once. Before, it asked GitHub for every card, and GitHub could turn down the new sign-in too for a while.
- Two tabs that each delete one of the last two columns at the same moment leave one of them on the board. Before, the board could lose both, with all their cards.

## [0.7.49.0] - 2026-12-30

### Added

- The owner and the name on a card are a link now. It opens the website of the repository in a new tab: the one given on GitHub, or the GitHub page when there is none. A tooltip names the address.
- **Set Website** in the menu of a card changes where the title leads. The address is saved as a link of the new type **Website**, so the note dialog lists the same one. An empty field goes back to the website on GitHub.

### Changed

- A card that was on a board before this version opens its GitHub page until you choose **Refresh from GitHub**, in **Board options** for the whole board or in the menu of a card.
- The website in the details of Repository Inbox and Project Cockpit is the saved **Website** link when there is one. The view **No deployment** counts it too.
- A link type of your own with the name of a built-in one is listed once.

### Fixed

- Links in an unknown form no longer keep the note dialog of a repository from opening.

## [0.7.48.3] - 2026-12-28

### Changed

- The large headings of the landing page are set in Mona Sans, the typeface of GitHub.

### Fixed

- The board on the landing page shows its columns and cards again. Its frame was empty.
- A card you drop on another column of that board no longer stays half transparent.

## [0.7.48.2] - 2026-12-28

### Changed

- A click outside the comment editor of a card closes it and saves what you typed. The click still does what it was made for: a click on **Note** opens the note. The editor stays open while the text is over 2,000 characters, because it cannot be saved then.

### Fixed

- A comment whose save got no answer is sent again when you press Enter or leave the field once more. GitBox took it for saved and dropped the text you typed.

## [0.7.48.1] - 2026-12-28

### Fixed

- A letter you type into a note and take back at once no longer stays behind as unsaved text.

## [0.7.48.0] - 2026-12-28

### Fixed

- A note you typed and did not save is kept while GitBox is open in more than one tab. A tab that was open first dropped every such text another tab had kept since, also when you only changed the theme there.
- The last words you type are there after a reload, also when it comes at once. After **Save** and a reload, the old text is no longer offered as an unsaved one.
- When two tabs hold different text for the same repository, a reload shows each tab its own.
- A note you open has the text another tab kept, without a reload.
- Project Cockpit shows the note its dialog has read, also when you close the dialog without **Save**.
- After you delete a link with the keyboard, the next link has the focus, or **Add URL** when no link is left.

## [0.7.47.3] - 2026-12-28

### Fixed

- An address you type for a link is saved however you leave its field. With the keyboard, Tab over **Save URL** to **Save** lost it without a word. It is part of the draft now, too.
- An address that is not valid is no longer left out of the save. It stays in its field with the reason, and **Save** leads you to it.
- Tab and Shift+Tab lead out of a link to the next control.
- Escape in the address of a link puts the old address back and leaves the dialog open. Escape and Enter of a Japanese conversion belong to the conversion.
- On a phone the type of a link stands above its address, and a long address no longer makes the dialog scroll sideways.

## [0.7.47.2] - 2026-12-28

### Changed

- Nothing changes in the app. Two end-to-end tests about the drop zones of a dragged column passed even when a zone did not react to the column. They now check what each zone says and how it grows, and that it goes back when the column leaves.

## [0.7.47.1] - 2026-12-28

### Changed

- Nothing changes in the app. The end-to-end tests on CI take the images of Supabase from `ghcr.io`. The first registry the Supabase CLI asks, `public.ecr.aws`, refused some runners, and starting the database took about 100 seconds there instead of 55.

## [0.7.47.0] - 2026-12-28

### Changed

- Nothing changes in the app. The end-to-end tests on CI take about 6 and a half minutes instead of 8 to 9. The tests that drag a column wait until the board has saved, not for a fixed time, and no longer run all in one of the twelve parallel jobs.

## [0.7.46.0] - 2026-12-28

### Changed

- The note dialog stays open until the note is stored. When a save fails, your text stays on the screen and the reason stands above the buttons.
- A note that is too long says by how many characters, and Save waits. The text over the limit is kept; before, what you typed over 20,000 characters was not in the draft.

### Fixed

- **Save** in the note dialog no longer writes over a note that was changed elsewhere while the dialog was open. Text and links that were added meanwhile, by an AI agent for example, are kept, and the notice says so. When the note was changed in another way, nothing is stored: the dialog says it, **Show the saved note** and **Show my text** lead from one text to the other, and Save stores the one you see. The same on Project Cockpit.
- A draft that meets a note that was changed elsewhere offers the same choice. Before, the later one of the two opened and the other was gone.

## [0.7.45.0] - 2026-12-28

### Added

- **Search** is the first row of the sidebar. It finds a repository on any of your boards, by its name, its owner or the board, and opens that board at the card. `⌘K` does the same. On a phone, where nothing opened the search before, it is the first icon of the rail.
- On a phone and a tablet the search has a close button, rows a finger can hit, and no hints for keys that are not there.

### Changed

- The repository whose name you typed in full comes first, then names that begin with it. When more than eight match, a line says how many there are.
- On a phone the board stands under the repository in the results, so the name of the repository is no longer cut after a few letters.

### Fixed

- While your repositories were loading, and when they could not be loaded, the search said "No commands found". Now it says which of the two it is.
- Closing the search puts the keyboard back where it was.
- Searching for the same repository a second time on its board leads to the card again.

## [0.7.44.0] - 2026-12-28

### Added

- The header of a column has a handle for the keyboard and screen readers, beside its color. Space picks the column up, the arrow keys move it. The mouse and a finger drag by the whole header, as before.

### Changed

- With a finger every item of a menu is 44px high, and a list that does not fit a low screen scrolls.
- On a phone the title and the first column of a board begin where the title of every page does.
- A board card gets a soft border under the pointer instead of a near white one, and the description of a card has closer lines.

### Fixed

- The frame of the control that has the focus no longer has a white line in the dark themes.
- The theme menu shows the swatch of Dark on a dark menu.

## [0.7.43.0] - 2026-12-28

### Changed

- Dialogs have the color of a card and a menu. In the dark themes they were darker than the cards they cover.
- **Note** opens with the editor and the cursor in it, 720px wide at most. The switch that hid the editor is gone.
- **Board Settings** keeps its height on every tab, and each tab has one filled button.
- One name for one thing: the dialogs of a column are **Add Column** and **Edit Column**, and the button at the foot of a column is **Add Repositories**, as at the top of the board.
- The steps in the dialog of a v1 plan have labels you can see, and a label stands 8px above its field in every form.
- On New Board the presets stand in line, and Cancel is narrower than Create Board.
- The filter of the organizations in **Add Repositories** has the room for their names.
- **Keyboard Shortcuts** has a title like other dialogs, and **Delete Account** stands inside its red box.

## [0.7.42.0] - 2026-12-28

### Added

- **Alt+T** leads the keyboard to the notifications, also from an open dialog. Keyboard Shortcuts names it.
- On Focus Board the stage `Done` offers **Mark v1 Done** also when you choose it in the details of a repository.

### Fixed

- The buttons of a notification work while a dialog is open, with the mouse, a finger and the keyboard: "Undo" over the details of a repository, for example. A press on the notification no longer closes the dialog behind it, and Escape on it goes back to the dialog.
- When a v1 plan could not be confirmed as saved, the dialog says so itself, with **Reload page** ready to press and a word to copy your text first. It also says when the plan turns out to be saved.
- On Repository Inbox, Focus Board and Project Cockpit the message after "Undo" stays its eight seconds. It vanished when the server answered fast.

## [0.7.41.0] - 2026-12-28

### Added

- Repository Inbox, Focus Board and Project Cockpit show **CI failing** on a repository whose last commit on the default branch fails its checks. It counts for Needs attention and for the health, like an open pull request. The details and **Compare** also name CI that passes, is pending or is not there.
- They show how old the last human commit is when a bot, or a push to another branch, makes a repository look fresher: "Pushed 1d ago", "Human commit 8mo ago". When none of the last ten commits is by a person, they say "No human commit in the last 10".
- When GitHub does not answer about this, the list and the counts stay, and a line says for how many repositories it is missing.

## [0.7.40.0] - 2026-12-28

### Added

- **A board without columns**: a board with one column shows its cards side by side over the whole board, without the column. Drag, undo and **Add Repo** work as before, and **Add Column** brings the columns back. Make one with the preset **No Columns** on **Create New Board**, or delete columns until one is left.

### Changed

- A board keeps its last column. The confirmation of **Delete Column** says when one column will be left.
- **Move to Another Board** and **Move Here** ask for no column when the board has only one, and the list of boards does not name it.

### Fixed

- A board whose last column was deleted no longer shows its loading skeleton for good.

## [0.7.39.2] - 2026-12-28

### Fixed

- When your boards cannot be read, the page says so and offers **Try again**. It said "No boards yet" and asked you to create the first one. Favorites did the same.
- The account page shows a dash for the number of boards and cards when it cannot read them, not 0.

## [0.7.39.1] - 2026-12-28

### Fixed

- The address of a link you are typing stays when you change the type of the link, and the cursor is back in the field. It was gone, and the row stood empty.
- An address that is only half typed stays when you delete the link above it.

## [0.7.39.0] - 2026-12-28

### Added

- An AI agent can add text to the end of the note of a repository, for example where to start next time (`append_project_note`). It cannot change or delete what the note holds. The page where you allow an agent says so, and the [MCP Server guide](https://gitbox-laststance.vercel.app/docs/mcp) lists the tool.

### Fixed

- Text you typed in a note and did not save stays when text was added after the saved note meanwhile. The dialog shows yours first and the added lines after it, and Save keeps both.

## [0.7.38.0] - 2026-12-28

### Changed

- Every page begins alike: its title at the same place and in the same size as the title of a board, one line under it. Titles stood at five places across and three down.
- **Create New Board** and **Favorites** show a skeleton of their own while they load, and the one of your boards has the shape of the page, so nothing jumps.
- The command palette is as high as its commands: **Sign Out** is in view without scrolling.
- Dates are written one way, Dec 28, 2026, and the headings of Account have no icons.

### Removed

- **Save Settings**. It saved nothing: a change on the settings page is stored the moment you make it, in this browser, and the page says so now.

### Fixed

- The switch for Compact Mode keeps its size on a phone. It was squeezed to 25 pixels, with its knob outside.

## [0.7.37.6] - 2026-12-28

### Fixed

- A note you typed and closed without **Save** is still there when you open it again, also after the comment or the v1 plan of the repository was saved, or an AI agent added a link. A link that was added meanwhile stands beside your text, so **Save** keeps both. Only when the note itself was saved elsewhere does the later one win, as before.

## [0.7.37.5] - 2026-12-28

### Fixed

- Nothing changes in the app. A shard of `pnpm e2e:parallel` no longer fails because another one clears the same folder, and the screenshots and videos of a red test stay: each shard has a folder of its own in `test-results`.
- A run of the end-to-end tests that waits for another one no longer keeps a processor core busy on macOS.
- A unit test holds that `package.json` has the version of the release.

## [0.7.37.4] - 2026-12-28

### Fixed

- An AI agent can save links and draft a v1 plan for a repository whose name another repository had before. What was saved for the older one moves to its new name first.
- An AI agent is told not to repeat a call that the database refuses, and which argument has a character that cannot be stored. It used to hear "run the call again" and got the same answer each time.
- You can save the note, links and comment of a repository again when its name still belongs to what was saved for another one.

## [0.7.37.3] - 2026-12-28

### Fixed

- **Try again** on an error page asks the server for the page again. On the boards, a board, the account page and Settings it drew the same error once more until you reloaded the page.

## [0.7.37.2] - 2026-12-28

### Fixed

- A link you open without being signed in leads to its page after the sign-in: a board, a card, a repository on Project Cockpit, Settings. It ended on the list of boards.

## [0.7.37.1] - 2026-12-28

### Fixed

- The browser's Back button shows a board with its comments and v1 plans as they are stored, also after a visit to another board and after a change by an AI agent or in another tab. Before, it showed those of the first visit until a reload.
- A comment or a v1 plan you changed is no longer replaced on the card by an older copy that was still on its way, and one whose save got no answer shows what is stored once the board has loaded again.
- **Comment saved** is said once the comment is stored, not before. A text that could not be saved stays in the editor.
- After Escape in a comment, the editor saves again when you leave it the next time. Escape drops what you typed.

## [0.7.37.0] - 2026-12-28

### Changed

- The sidebar has the colors of the theme you chose, in all 14 themes. It was gray in every one of them.
- The sidebar marks where you are on a board (**Boards**) and on the account page (your name) too.
- All rows of the sidebar have one size, and icons and texts each stand on one line. The icons stay where they are when the sidebar opens or closes. **Boards** and **Favorites** stand beside the other pages; the heading that folded them is gone, and "All Boards" is called **Boards**, as in the command palette.
- The logo of the sidebar opens your boards, and has the color of the theme.
- The links of Favorites back to your boards look like the other buttons of the app.

## [0.7.36.0] - 2026-12-28

### Changed

- In Compact Mode an approved v1 plan is one button on its card, `v1 · 2 left` or `v1 · Ready to release`. A press opens the rest of the plan on that card, a second press closes it. A draft stays whole, because it waits for you.
- A draft of a v1 plan has a solid frame and a badge **Draft**, in place of the dashed box.

## [0.7.35.4] - 2026-12-28

### Fixed

- The name of a private repository stays between you, GitHub and GitBox. Repository Inbox, Focus Board and Project Cockpit keep the search and the open repository in the address, and that address went into error reports (Sentry) and page counts (Vercel). Addresses are now cut before they are sent, and so are the names in requests to GitHub, the texts of saved notes, the names on pressed buttons, and the links in session replays. Page views are still counted.
- The privacy policy names Sentry and the page counts.

## [0.7.35.3] - 2026-12-28

### Fixed

- Nothing changes in the app. The end-to-end tests on CI run on the pinned Bun 1.5.0, as on a developer's machine. They ran on 1.3.10, where a request sometimes never got its answer; the slowest shard took 438 seconds instead of 473.

## [0.7.35.2] - 2026-12-28

### Fixed

- Nothing changes in the app. The instructions for CodeRabbit no longer ask for what this repository has stopped doing, and those for tests and Server Actions reach their files again.

## [0.7.35.1] - 2026-12-28

### Fixed

- Nothing changes in the app. `pnpm storybook` draws the stories again, and the type check covers the files in `.storybook`.

## [0.7.35.0] - 2026-12-28

### Added

- **Tiers**, a new preset on **Create New Board**: a board with the columns Tier 1 to Tier 4, for ranking repositories by importance.

## [0.7.34.7] - 2026-12-28

### Fixed

- A repository keeps its note, links, comment and v1 plan when it is renamed or moved to another owner on GitHub, and it keeps its one card. Before, they could show on another repository that took the old name, with an approval you never gave to it.
- A repository you added again after a rename lets you approve and change its v1 plan. Every press was refused.
- You can add a repository that took the old name of one on your board. The picker did not offer it, and the add failed.
- An AI agent that asks for a repository by its new name finds its card.

## [0.7.34.6] - 2026-12-28

### Changed

- The tabs of **Board Settings** answer to the keyboard as a screen reader announces them: Left, Right, Home and End go from tab to tab, and the Tab key stops there once. With a finger each tab is 44px high.

## [0.7.34.5] - 2026-12-28

### Fixed

- The frame around the control that has the keyboard focus can be seen in every theme. It was too pale in the system light theme, in Sunrise and in Plum, and links without a frame of their own had half of its color in all themes.

## [0.7.34.4] - 2026-12-28

### Fixed

- A display setting of a board no longer goes back on its own when two tabs are open. Board Settings saves only what you changed, and the board then shows what is stored, also what another tab saved meanwhile.
- **Show Subtitle** and the **Cards** tab no longer overwrite each other when both are saved at the same moment.
- A choice on the Cards tab that is not saved yet stays when you switch **Show Subtitle** in between.

### Changed

- **Save Settings** without a change closes the dialog and saves nothing.

## [0.7.34.3] - 2026-12-28

### Removed

- Nothing changes in the app. An end-to-end test for a repository without an owner is gone: it never got such a repository to see. A unit test covers the case.

## [0.7.34.2] - 2026-12-28

### Changed

- Nothing changes in the app. The workflows that test and apply the database migrations run Supabase CLI 3.8.0, the version used on a developer's machine.

## [0.7.34.1] - 2026-12-28

### Changed

- The database can write one display setting of a board and leave the others as they are (`merge_board_settings`). Nothing on a page changes yet: the next version makes Board Settings use it.

## [0.7.34.0] - 2026-12-28

### Added

- When you ship a repository on Focus Board and its v1 plan is approved, the message after the move offers **Mark v1 Done** beside "Undo". One press marks the plan done with every step ticked, and the card on the board shows it. Shipping alone changes no plan, and marking a plan done moves no repository.
- If an AI agent or another tab changed the plan meanwhile, nothing is marked: a message says so, and the page loads the current plan.

### Fixed

- On Repository Inbox, Focus Board and Project Cockpit the message of a saved next action no longer shows the "Undo" of the move before it.

## [0.7.33.0] - 2026-12-28

### Added

- **Project Cockpit** shows what each repository on your boards needs, in one place: its next action, its note and the services behind it. It is the third link of the sidebar, and **Open in Project Cockpit** in the menu of a card leads to the details of that repository.
- The links of a repository stand in groups: Deployment, Database, Monitoring, Design, Product and Other. Your own link types are in Other, with the name you gave them.
- **Deploy** opens the deployment of a repository, or its website on GitHub. Without either, **Add deploy** opens the note dialog.
- Edit the note and the links without leaving the page. It is the dialog you know from the board, and both show the same note.
- A card whose repository was deleted on GitHub says so and leads to its board. Its note is still there.
- Three views (Active, Needs attention, All cards), search with `/`, and **Compare**, as on Focus Board.

### Changed

- `?repo=` in the address of the three pages finds a repository in any letter case, and Project Cockpit also by the name its card had before a rename.

A card on a board looks as before. Nothing on this page changes anything on GitHub.

## [0.7.32.0] - 2026-12-28

### Added

- **Focus Board** shows what to work on now: every repository that is on a board or has a stage, in the columns Now, Waiting, Later and Shipped. It is the second link of the sidebar. A repository on no board that you set to Active in Repository Inbox stands in Now at once.
- Drag a card by its handle, with the mouse, a finger or the arrow keys, or press the button for its next step: **Start**, **Polish**, **Ship**, **Reopen**. The card moves at once. If the save is refused, it goes back and a message says why.
- Now aims for three and warns above five. It never refuses a sixth.
- **Compare** shows two or three repositories side by side: stage, priority, next action, health, last push, open issues and PRs, and the steps of the v1 plan.
- Search with `/`, narrow to one priority, and sort. The address keeps all of it.

Nothing on this page changes anything on GitHub.

## [0.7.31.0] - 2026-12-27

### Added

- **Repository Inbox** lists every GitHub repository of yours, on a board or not, and lets you give each one a stage: Inbox, Active, Polish, Waiting, Someday, Paused, Maintenance, Done or Archived. It is the first link of the sidebar.
- Give one stage to many at once: search or pick a view, select all matching repositories, move them. One press moves the ones further down the list too, and **Undo** brings back what each had before.
- Views show what needs you: open issues and pull requests, repositories without a push for 90 days, and those without a deployment.
- The list comes first and the numbers of issues and pull requests follow. A number GitHub does not give says "Counts unavailable", never 0.
- The details of a repository hold its next action, its priority and the links to GitHub, and show the note, the links and the v1 plan of its card.
- Sort with the keyboard alone: `/` searches, and after a new stage the next repository is ready.

### Changed

- The privacy policy says what GitBox stores about private repositories. It named public ones only.

Nothing on this page changes anything on GitHub. A stage stays in GitBox.

## [0.7.30.2] - 2026-12-27

For people who work on GitBox. Nothing changes in the browser.

### Changed

- **The E2E tests leave your local data alone.** `pnpm e2e` and `pnpm e2e:parallel` run on a Supabase stack of their own, so your sign-in, your boards and your cards on `http://localhost:3008` outlive every run, and you can use the app while the tests go on.
- E2E runs of several worktrees wait for each other instead of emptying each other's database. A run that was killed blocks nobody.
- A full local run took 257 seconds instead of 422.
- `pnpm e2e:stop` removes the stack of the E2E tests.

### Fixed

- A new worktree is ready to work in: Claude Code, the Codex app and Cursor copy the two env files it needs, and never the production one. The README names the Supabase CLI, its version and the browser of the tests.

## [0.7.30.1] - 2026-12-27

### Added

- Groundwork for Repository Inbox, a page that will list every GitHub repository of yours: the database can keep a stage, a priority and a next action for each one, for your eyes only. Nothing changes in the browser yet.

## [0.7.30.0] - 2026-12-23

### Added

- **The board list says what is on a board**: how many repositories, when it last changed, and how many stand in each column. Before, a board showed only the day it was made, without saying so.
- **Compact Mode works.** The switch in Settings was stored and nothing used it. Now the cards and columns take less space, and a description takes one line.
- **G B**, **G S** and **N** open the boards, the settings and the form for a new board. The command palette named these keys all along.
- Each column says how many cards it holds, and its name stays in sight while you scroll.

### Changed

- **Calmer cards.** The owner stands small above the repository name. A card without a comment has a small **Comment** button beside Note instead of a dashed box, so more cards fit on the screen.
- **Add Repositories** is the one filled button of a board. Board Settings, Copy Link and Refresh from GitHub are in the **⋯** menu beside Add Column.
- Columns have a fill of their own, and cards stand out more from the page in the dark themes.
- Edges and gaps line up: the menu of a card, the board list with its title, and the space between a title and its description.

### Fixed

- **The Cards tab of Board Settings keeps what you choose.** GitHub Description had no effect at all, and Inline Comment, the font size and the font weight were gone after a reload. A second save on the same visit works too.
- **Keyboard Shortcuts** in the command palette opens the help, not a notice with a list of its own.

### Removed

- **Show Card Metadata** in Settings. It never changed anything.

## [0.7.29.0] - 2026-12-23

### Added

- **Connect your own AI agent.** The MCP server now works for every GitBox user, each on their own boards. Add it to Claude Code with one command, sign in with a second one and press **Allow**. There is no token to create or copy. The guide in the sidebar has the steps.
- **Connected Agents** on your account page lists the agents you allowed. **Disconnect** takes effect at the agent's next call.

### Changed

- **Sign Out** signs out this browser only. Your other browsers and your agents stay signed in.
- An AI agent adds public repositories only. Add a private one in GitBox; your agent can work on its card from then on.
- If you run your own GitBox: agents sign in through Supabase Auth, so `GITBOX_MCP_TOKEN` and `GITBOX_MCP_OWNER_ID` are gone. Switch on the OAuth server of your project, and let `GITBOX_MCP_GITHUB_TOKEN` see public repositories only. The guide says how.

## [0.7.28.2] - 2026-12-23

### Security

- Groundwork for letting every user connect an AI agent of their own: a token issued to an agent opens no table through the database API, no page and no server action. Only the MCP server will accept it. No such token exists yet, and nothing changes in the browser.

## [0.7.28.1] - 2026-12-23

### Added

- **MCP Server** in the sidebar, under Shortcuts. It opens the guide in a new tab, so your board stays open beside it.

## [0.7.28.0] - 2026-12-23

### Added

- **MCP Server** guide at `/docs/mcp`, readable without an account and linked from the landing page. It shows how to connect an AI agent to your own GitBox: the three variables, a command that checks the server, the command for Claude Code, requests to try, every tool, and what to do when something is refused.

### Changed

- The GitHub token of the MCP server needs only the permission Metadata: Read. The docs asked for Contents: Read, which also opens the files of your private repositories.
- Between 768px and 1023px the links of the landing page's navigation stand between the logo and the sign-in button.

## [0.7.27.0] - 2026-12-23

### Added

- You can now read, edit and reopen a v1 plan after you approved it, also when the repository is marked v1 done. **Edit v1 Plan** stands in the card's menu for every plan, and its dialog has a **State**: Draft, Approved or v1 done. Correcting the text of a done plan keeps its date and its release link.
- **Hide Comment** and **Show Comment** in a card's menu decide for that repository alone whether its card shows the comment, the empty "Add comment" box included. It works on a board that shows comments and on one that hides them, and it stays with the repository when the card is removed.

### Changed

- Saving an approved plan with another text keeps it approved, unless you choose Draft. Before, every change turned it back into a draft.
- **Remove from Board** is the last item of a card's menu.
- The end-to-end tests run on the Bun test runner. The app they test still runs on Node.

### Fixed

- Leaving a comment editor no longer saves an older text over one that another tab wrote meanwhile.
- When a comment, its color or its visibility could not be saved, only that part goes back to what it was.

## [0.7.26.0] - 2026-12-23

### Added

- You can now write a repository's v1 plan yourself. **Add v1 Plan** on a card opens a dialog for the v1 definition, up to three steps and a proof link, and saves a draft for you to approve.
- **Edit v1 Plan**, the pencil on a plan that is not done, changes any of it. Changing an approved plan turns it back into a draft; a step you had ticked stays done while its text stays, and saving without a change keeps your approval.
- When an agent or another tab changes the plan while the dialog is open, nothing is saved over it unseen. Your text stays, and the dialog names what is new before you press Save again.

### Changed

- Clear v1 Plan always asks first, for a draft too.

## [0.7.25.0] - 2026-12-22

### Added

- A card whose repository has a v1 plan now shows what is left until v1: the draft an agent wrote with Approve, the steps with tick boxes once you approved it, Mark v1 Done when nothing is left, and one line with the date (and the closing release, when an agent saved one) once it is done. A Proof link opens the CI run behind a plan.
- Clear v1 Plan in a card's menu takes the plan away. Once you have approved the plan, it asks first.
- A card that shows an older plan than the stored one saves nothing: it says the plan has changed and loads the current one, so you never approve or clear a plan you did not see.

## [0.7.24.0] - 2026-12-22

### Added

- AI agents can now work your repositories toward v1 through the MCP endpoint. An agent drafts a repository's v1 plan (one sentence of what v1 does, at most three steps left), rewrites or clears its draft, ticks the steps of a plan you approved, and marks the repository v1 done with the link to its closing release. It can also list which repositories are closest to v1 and move a card to another column or board. No tool can approve a plan, so approving stays with you. The card in the app does not show the plan yet.

## [0.7.23.0] - 2026-11-22

### Added

- AI agents can now operate GitBox boards through a first-party MCP endpoint at `/api/mcp`: list boards and columns, check where a repository is placed, add a repository to a board, read a repository's project memory, and merge dashboard links (Supabase, Vercel, Resend, and custom types) into it — all with the same ownership, GitHub-verification and rate-limit rules as the UI. Secured with a dedicated bearer token; disabled unless configured.

### Changed

- Local Supabase config uses the renamed `local_smtp` section (the `inbucket` name is no longer read by current CLI releases).

## [0.7.22.0] - 2026-11-21

### Added

- Project notes that are empty now open collapsed, freeing the dialog space for links; a switch next to the Note label opens the editor when you want to write.
- The show/hide switch is remembered per repository, and a character count appears beside it when a hidden note still has content.
- The note editor's bottom edge is a drag handle — pull it to resize, or focus it and use the arrow keys. The height is remembered across sessions.

## [0.7.21.0] - 2026-10-18

### Changed

- Settings now has the same sidebar as the other signed-in pages.
- Closing a project note puts the keyboard back on that card.
- The Add Repositories visibility filter is a list like the organization filter, and star counts use the same star icon as the rest of the app.

## [0.7.20.0] - 2026-10-18

### Changed

- Theme-colored text on the page now uses a readable link color, including the login Terms and Privacy links and a board name under the pointer. Comment Save stays the page text color so it can be read on a tinted comment.

## [0.7.19.0] - 2026-10-18

### Changed

- Near-limit character counters, unconfirmed save messages, and the favorite star now use theme colors, so they stay readable when you switch themes.

## [0.7.18.0] - 2026-10-18

### Changed

- Busy labels such as Creating, Saving, and Loading repositories now end with an ellipsis character, as do New Board and Add custom type. Search placeholders still use three dots.

## [0.7.17.0] - 2026-10-18

### Changed

- Account now shows Profile, Account Data, and Danger Zone as sections of one page. The two counts sit in a row without a tile around each.

## [0.7.16.0] - 2026-10-18

### Changed

- Card, comment, and column menus are 36px tall. On a touch screen their tap target is 44px, as is Close on a dialog and the held-repository row actions.

## [0.7.15.0] - 2026-10-18

### Changed

- The signed-out landing page now names what GitBox does, uses a display face on its headings, and shows the page without a fade-in. The Kanban Board card is the featured one.

## [0.7.14.0] - 2026-10-18

### Changed

- A failed drag, undo, or remove still puts cards and columns back only when the screen still shows that same attempt. If the board has moved on, the page asks for a fresh copy instead of overwriting it.

## [0.7.13.0] - 2026-10-18

### Fixed

- Pressing Z after a column was deleted no longer moves the columns that remain. An older layout is restored only when every column in it is still on the board and two columns would not land on the same cell.
- A card is not sent back to a column that was deleted. It keeps its place in its current column, and the other cards in that undo still go back.

## [0.7.12.1] - 2026-10-18

### Changed

- The note on a failed card move now counts that save, and a save that throws asks for a fresh copy of the board.

## [0.7.12.0] - 2026-10-18

### Fixed

- When a board takes longer than 15 seconds to reload, the page stops waiting and offers Try again. That retry does not line up behind the request that never answered.

## [0.7.11.0] - 2026-10-18

### Fixed

- After a card is dragged, the browser's Back button leaves it in the column it was dragged to.

## [0.7.10.0] - 2026-10-18

### Fixed

- Dragging a card no longer rewrites the saved settings. Changing the theme still saves it.

## [0.7.9.0] - 2026-10-18

### Fixed

- After Z fails to save an undo, the next Z tries that same undo again. A second failure of that step gets out of the way, so an older undo can still run.

## [0.7.8.0] - 2026-10-18

### Fixed

- A board fetched just before a column edit, an added card, a removed card, or a refreshed GitHub description no longer puts the older copy back on screen.

## [0.7.7.0] - 2026-10-18

### Fixed

- A board change that fails to save says what the screen did. A removal the server refused keeps that sentence when the card comes back. A save that never got an answer puts the old layout back and reloads the board, because the change may already be stored. Offline, that is one notice, it stays up while a save is still going out, and it can be closed.

## [0.7.6.0] - 2026-10-18

### Added

- The test suite fails if the proxy stops running for the error-report path, including a capital M or a trailing slash, or if Sentry's own tunnel rewrite is no longer `/monitoring(/?)`.

## [0.7.5.0] - 2026-10-17

### Fixed

- A burst of error reports or sign-in attempts is counted once across the servers that handle it. When that shared count does not answer, the app still limits the one server that received the request.

## [0.7.4.0] - 2026-10-17

### Fixed

- Error reports sent to Sentry no longer carry every header the browser or the host attached. The tunnel forwards only the few the ingest needs.

## [0.7.3.0] - 2026-10-17

### Fixed

- Letting go of a column, even in the same moment you pick it up, takes the drop places off the board. They follow the drag itself, so they no longer stay behind until the next drag.

## [0.7.2.0] - 2026-10-17

### Added

- The browser checks now cover a board drag handle and a card pointing at a stable description, Favorite Boards leaving that description off the page, coming back to the button that opened Add Repositories, putting the cursor back on an empty comment, leaving an unedited note out of the draft, clearing drafts and the last move destination on Sign Out while keeping the theme, replacing a stale card description from GitHub, and keeping a deleted column gone when a column move is undone.

## [0.7.1.0] - 2026-10-17

### Removed

- The database no longer keeps anything for board sharing: the public flag of a board, its share code and the lookup that served shared boards are gone. The oldest app build that runs on this database is the one released as 0.7.0.0 (merge commit `a3a3090`).

## [0.7.0.0] - 2026-10-16

### Removed

- Public board links are gone. A board opens only for the account that owns it: Board Settings no longer has a Sharing tab, and an old `/public/…` link leads to the sign-in page, or to "not found" when you are signed in.
- Add Repositories, Move Here and Move to Another Board no longer warn about who sees a shared board, and the board list no longer marks one with a globe.

### Changed

- Copy Link copies the board's own address, without the part that points at a card, and says that only the account that owns the board can open it.
- Move to Another Board opens on the board your last move from this board went to, or else on your newest board.
- The "Board not found" page says that a board opens only for the account that owns it.

## [0.6.0.0] - 2026-10-15

### Added

- A repository keeps its note, its links and its comment when its card goes. Remove it from a board, delete its column or delete its board, add the repository again (to any board), and the note, the links and the comment are back.
- The Add Repositories picker marks a repository that has something kept, for example "Saved: note, 3 links, comment", so you can tell which ones you wrote about before.

### Changed

- "Remove from Board", "Delete Column" and "Delete Board" say that the note, links and comment of the repositories are kept for when you add them again. "Remove from Board" no longer points to "Move to Another Board" as the way to keep them.

### Fixed

- A note that cannot be loaded no longer opens as an empty editor, where saving would have replaced the note with nothing. A message says the note could not be loaded, and the editor stays closed until you try again.
- A note the server refuses to save now says so and keeps what you typed: open the note again to save it. Before, the text was thrown away without a word.

## [0.5.1.0] - 2026-10-14

### Fixed

- The list of boards no longer throws away the page the server sent (React error 418) when a board was made between midnight in UTC and midnight where you are. The day a board was made, and the day your account was linked on the account page, are shown in your own time zone once the page has loaded.
- A shared board no longer throws away its page in a browser set to a language that writes 1.234 for 1,234: star counts are written the same way on the server and in the browser.

## [0.5.0.0] - 2026-10-14

### Removed

- Maintenance Mode: the Maintenance page, "Move to Maintenance" in a card's menu, and the Maintenance entries of the sidebar and the command palette. To set a repository aside, move its card to a board you keep for that. Every repository that was in Maintenance is now a card on a board named "Maintenance" in your board list, with its note, links and comment.

### Added

- "Move to Another Board" can create the board it moves to: press "New Board...", name it, and the card goes there.
- On a phone the sidebar's toggle opens the full sidebar, with its labels, over the page. The toggle stays where it was, so a second press closes the sidebar again; the page behind it, Escape or a link close it too.
- The Add Repositories picker and "Move to Another Board" say so when the board is shared by a public link: anyone who has the link will see the repositories you put there.

### Changed

- A board is created together with its columns in one step, so a creation that fails leaves no board without columns. When the connection drops and nobody can tell whether the board was created, the message says that and sends you to your boards before a second try.
- Below 768px the sidebar is an icon rail and the page uses the rest of the screen. It was 256px wide and left a phone 119px for the page.
- After "Move to Another Board" or "Remove from Board" the keyboard focus goes to the next card of the column instead of the top of the page.
- "Move to Another Board" waits 15 seconds for an answer, then says that the move could not be confirmed and offers "Reload page". It says the same when the server could not tell whether the card was moved, instead of calling that an error.
- A column's color has to be a six-digit hex color (`#RRGGBB`), and a board has at most 100 columns when it is created.
- Toasts use the colors of the chosen theme, and in a dark theme the browser draws its own parts (scrollbars, the list of a native select, autofill) dark too.
- A card's menu button is named after the owner and the repository ("Open menu for owner/name"), and the sidebar tells a screen reader which page is open.
- Controls that appeared only under the mouse pointer (a card's menu, a comment's menu, the favorite star) are always shown on phones and tablets, where the main pointer is a finger.

### Fixed

- Opening a board a second time no longer fails to hydrate (React error 418) and render twice: the board is no longer kept in the browser's storage.
- The red of destructive buttons, menu items and counters is readable in the dark themes, and toast text, the character counters and the favorite star pass the contrast minimum on all 14 themes.
- The Add Repositories picker stays on the screen at every window width: it spans a phone's screen, and on a tablet or a narrow laptop window its left part is no longer cut off. Its search box and its Cancel / Add row stay in view on a short window, also when a long board title pushes the header down or the header changes while the picker is open. Where its button stands too low in a short window, the picker moves up over the header instead of shrinking.
- The label of the page you are on in the sidebar, the name of the current theme (also under the mouse pointer), the badges of selected repositories, the chosen Font Size and Font Weight in the board settings and the counter of a note near its limit are readable on all 14 themes.
- In the Add Repositories picker the description, the stars and the check mark of a repository that is selected or under the mouse pointer are readable on all 14 themes. So is the check mark of the current theme and of the current comment color while its menu item is highlighted.
- On a phone the list of themes opens inside the sidebar instead of running off the screen, and the sidebar ends where the visible screen ends, so the account link and "Sign Out" can be reached while the browser shows its bars.
- `Z` no longer undoes a drag on the board behind the command palette, behind the Add Repositories picker, or behind the sidebar while it is open over the page.
- On a window between 640px and 767px wide the sidebar opens over the Add Repositories picker instead of under it.
- In a comment's menu a click or a tap on "Color" opens the colors, and Enter or Space on the menu button opens the menu. Both opened the comment's editor before, so a phone or a tablet had no way to the colors, and choosing a color with Enter opened the editor as well.
- An item in the menu of a card or of a column, the "Note" button of a card and the menu button of a column answer when the mouse moves a little while it is down and when a finger rests on them before it lifts. The card or the column was picked up instead, and nothing else happened: "Move to Another Board" on a slow tap, "Edit Column", the colors of a comment and "Note".
- Enter and Space on the "Note" button of a card open the note. They picked the card up for a keyboard drag before.
- While a comment is being edited, a press on the editor's counter or edge no longer picks the card up.
- Escape during a column drag puts the board back as it was. The drop zones for a new row and for empty places stayed on the board until the next drag before.
- A name of one long word (snake_case, no space or hyphen) no longer pushes what stands beside it out of reach. The menu of a card stays on the card, "Column options" stays in its column, the buttons of a board's header and "Create Board" stay on the screen, a board's name stays on its card, and a dialog that shows such a name stays as wide as a phone's screen, with its lists of boards and columns. The name breaks where its line ends. An ordinary word is left whole.
- On a phone "Create Board" stands under the title and the subtitle of the boards page. Beside the button the title had 120px there: a title of one word either pushed the button past the edge of the screen or had to break.
- The board settings fit a phone's screen: its four tabs take a second row there instead of making the dialog scroll sideways. A screen reader says which tab a panel belongs to and finds the sections of the Cards tab one level under the dialog's title.
- In the Add Repositories picker, Escape in the open list of organizations closes that list and leaves the picker open with what you typed and selected. It closed the picker as well before.
- After a move the server refused or nobody could confirm, after a board creation nobody could confirm and after a failed load of the boards, a screen reader reads the message together with the control the keyboard lands on ("Move", "Reload page", "Reload boards", "Open your boards", "Try again").
- The Sharing tab of the board settings names the subtitle among what a public link shows.
- After a board creation the server refused, the keyboard focus is back in the name field.
- A dialog scrolls on a short screen, has one title for a screen reader, and its close button is a 32px target (44px for a finger).
- The loading skeleton of the account page has the shape of the page and fits a phone.
- A board creation that fails is reported once, in the form, with the name field marked.
- Headings of a board and of the board list are in order (one h1, then h2), and a board page has one main region for a screen reader instead of two.
- "Sign Out" is written the same way in the sidebar, on the account page and in the command palette.

## [0.4.2.0] - 2026-10-11

### Fixed

- Reloading the board after a failed save no longer closes an open dialog, drops text that was typed but not saved, or empties the undo history. Every page was built again from scratch whenever its data was fetched again; now only what changed is updated.
- The Maintenance page keeps its search text, sort order and view after a repository is restored or deleted.

## [0.4.1.0] - 2026-10-11

### Fixed

- Errors on pages seen while signed out (the landing page, the login page, a shared board) are now reported. Their reports were redirected to the login page and lost.
- A save that fails no longer puts an older board layout over newer changes. The board puts back only what that save changed, and reloads when something else changed in the meantime. This covers card and column drags, undo, Remove from Board and Move to Maintenance.
- Reloading the board after a failed save no longer replaces a drag made while the reload was on its way.
- The message after a failed drag or undo says what happens next: "You're offline. Try again when the connection is back." without a connection, "Reloading the board to show what was saved." when the board is fetched again. Repeated failed drags replace one message instead of stacking.
- Opening a board link while signed out leads to the login page instead of "Board not found".
- The app manifest and the link preview images load without a session. They were redirected to the login page.

### Changed

- A board opens at `/board/<id>` for its owner only. To show a board to someone else, turn on Public Sharing and send the public link. A `/board/<id>` link sent to another person earlier now shows "Board not found", and that page says to ask for the public link.
- Copy Link copies the public link when the board is shared, and says that only you can open the link when it is not.
- A shared board can be opened only with its link. Shared boards can no longer be listed, and the shared page no longer receives the owner's user id or the board's settings. It shows at most 1000 columns and 1000 cards.
- A share link that is mistyped or no longer shared shows its own "This shared board isn't available" page.
- Error reports go to this app's own Sentry project only, and session cookies are no longer sent along with them.
- The address that receives error reports limits how many it forwards from one client (120 a minute on each server instance) and refuses a report that declares more than 20 MiB.

## [0.4.0.0] - 2026-10-11

### Added

- A repository can now sit on only one of your boards, and never on a board and in Maintenance at once, so its note, links and comment live in one place.
- The Add Repositories picker lists repositories that are already on another board or in Maintenance under "Already placed elsewhere", each with a link to where it lives, instead of offering them again.
- When a repository was placed somewhere else after the picker opened (for example in another tab), the picker says which board holds it instead of adding a second card.

### Changed

- Restoring a repository from Maintenance or moving a card to another board now names the board that already holds the repository instead of showing "An unexpected error occurred".
- The "Remove from Board" confirmation states that the card's note, links and comment are deleted for good and that adding the repository again does not bring them back.
- An empty picker tells apart "nothing left to add" from "the current search or filters hide everything".
- Adding more than 100 repositories at once is refused with a message that says so.

### Fixed

- Pressing Z to undo a drag no longer brings back a card that was moved to another board, sent to Maintenance or removed in the meantime, and saves the card order exactly as shown on screen.
- A card can no longer end up in a column of a different board, where it was shown on no board.
- Pressing Enter to confirm Japanese (IME) input in the picker's search box no longer adds the selected repositories. Enter on Cancel, on a selected badge's remove button or on a repository row no longer submits the selection either.
- The picker stays inside short browser windows and scrolls instead of pushing its buttons off screen.
- A previous error in the "Move to Another Board" dialog disappears when another board or column is chosen.

## [0.3.3.0] - 2026-10-07

### Fixed

- Keep the repository picker visibly loading during GitHub reauthentication and reopen it in the selected column when authentication completes.
- Preserve the latest column choice, cancellation, and board query/hash across authentication; show an error when a resumed session still lacks a GitHub token.
- Keep saved organization filters readable while repositories load and restore the default column after closing the resumed picker.

## [0.3.2.0] - 2026-10-05

### Changed

- Updated all direct dependencies to their latest stable releases, including Next.js 16.3.8, React 19.3, Sentry 11, MSW 3, Vitest 5, and Motion 14.
- Adopted the TypeScript 7 native compiler for typechecking while keeping the TypeScript 6 API available to ESLint and other tools that require it.

### Fixed

- Migrated Sentry and MSW configuration to their current APIs and refreshed the test Service Worker.
- Kept unit tests stable with Motion's JavaScript animation fallback in Happy DOM.

## [0.3.1.3] - 2026-05-27

### Removed

- Dead read-path query functions left orphaned by the v0.3.1.0 single-embed migration: `getStatusLists`, `getRepoCards`, and `getBoardData` (`src/lib/actions/board.ts`), and `getCommentsForCards` (`src/lib/actions/project-info.ts`). All four had zero callers — the `/board/[id]` read path has resolved through `getBoardBundle`'s PostgREST nested embed since v0.3.1.0. Pure code removal: no runtime, schema, or behavior change. `createDefaultStatusLists` (still called by `createFirstBoardIfNeeded` and the board-data no-columns fallback) and `getCommentsCore` (still used by `maintenance-project-info.ts`) are retained.

## [0.3.1.2] - 2026-05-27

### Added

- E2E coverage for the `/board/[id]` not-found contract (`e2e/logged-in/board-not-found.spec.ts`): a malformed board id (rejected by `boardIdSchema` before any Postgres round-trip) and a well-formed but unseeded board UUID (`.maybeSingle()` resolves `null`) both render the segment-local "Board not found" boundary. Previously the `getBoardBundle` `null` ⇒ `notFound()` path was only covered indirectly; this is the first end-to-end assertion that an invalid `/board/[id]` URL reaches the 404 page. Asserts page content rather than HTTP status, since the Next.js App Router may stream a 200 before `notFound()` throws.

## [0.3.1.1] - 2026-05-27

### Added

- Unit tests for `logBoardTiming` (`src/lib/utils/board-timing.ts`) locking the `BOARD_TIMING_LOG` opt-in contract: a silent no-op when the flag is off (the production default), and exactly one structured line tagged `board-timing` carrying the board id plus every timing segment when it is on. Regression cover against accidental production log spam and against renaming the `board-timing` module tag that operators grep on.

## [0.3.1.0] - 2026-05-25

### Changed

- `/board/[id]` read path collapsed from a four-query waterfall (plus a duplicate board fetch) into a single PostgREST nested embed (`board` + `statuslist` + `repocard` + each card's `projectinfo` comment), deduplicated across `generateMetadata` and the page render via `React.cache()`. The board detail page now resolves its data in one database round-trip.
- Embedded repo cards are ordered by `order` ascending, so that if a board ever exceeds the PostgREST embed row cap, truncation drops the highest-order cards deterministically (parity with the previous `getRepoCards` ordering). `remapBoardEmbed` still re-sorts for render, so normal boards are unaffected.

### Added

- `BOARD_TIMING_LOG` flag and `logBoardTiming` utility (`src/lib/utils/board-timing.ts`) for opt-in board read-path timing instrumentation.
- Unit suites for `remapBoardEmbed` (column/card ordering, comment parity, RLS no-leak) and `getBoardBundle` (malformed-id 404 guard, no Postgres round-trip).

### Fixed

- `/board/<malformed-uuid>` now returns 404 instead of 500: `getBoardBundle` validates the board id with `boardIdSchema` before querying Postgres, restoring parity with the previous read path and avoiding Sentry noise.
- `generateMetadata` falls back to a generic "Board" title on a transient embed failure instead of throwing. A `React.cache`-memoized rejection would otherwise surface during metadata generation; the page render still replays the same rejection, so genuine failures are not hidden.

## [0.3.0] - 2026-04-29

### Added

- Silent GitHub OAuth token refresh on expired provider token. When a Server Action returns `errorCode: 'GITHUB_TOKEN_MISSING'`, the client redirects to `/api/auth/github/refresh?next=<path>`, which silently re-runs OAuth via Supabase and returns the user to the original page.
- `sanitizeNextPath` utility for open-redirect-safe `next` query parameter handling. Reused by `/auth/callback` and `/api/auth/github/refresh`.
- `getForwardedClientIp` utility consolidating `x-forwarded-for` parsing for rate-limit IP resolution.
- `handleGitHubTokenMissing` client helper with module-level lock and `sessionStorage` attempt counter for loop protection.
- `errorCode: 'GITHUB_TOKEN_MISSING'` discriminant on `ActionResult<T>` failure variant; emitted by 4 GitHub Server Actions.
- Unit tests for the refresh route, both new hooks, the client helper, the cookie module, the 401 interceptor, and `errorCode` propagation across GitHub Server Actions.
- E2E spec covering the refresh route's attempt-cap bail-out (`e2e/logged-in/silent-token-refresh.spec.ts`).
- gstack skill-routing rules in `CLAUDE.md`.

### Changed

- GitHub provider token cookie TTL extended from 8 hours to 30 days, aligned with the Supabase refresh token lifetime. Cookie remains `httpOnly`, `secure` (production), and `SameSite=Lax`.
- `signOut`, `deleteAccount`, and the axios 401 interceptor now use the shared `deleteGitHubTokenCookie` helper.
- `auth.ts`, `github.ts`, `public-board.ts`, and the refresh route now use the shared `getForwardedClientIp` helper for consistent x-forwarded-for parsing.

### Fixed

- Bookmark-after-8-hours bug: users returning to a bookmarked `/board/<id>` after the previous 8-hour cookie window no longer hit "GitHub token not found. Please sign in again." The flow now silently re-authenticates and lands them back on the original page.

## [0.2.0] - prior

Initial tracked release.

[Unreleased]: https://github.com/laststance/gitbox/compare/v0.3.1.3...HEAD
[0.3.1.3]: https://github.com/laststance/gitbox/compare/v0.3.1.2...v0.3.1.3
[0.3.1.2]: https://github.com/laststance/gitbox/compare/v0.3.1.1...v0.3.1.2
[0.3.1.1]: https://github.com/laststance/gitbox/compare/v0.3.1.0...v0.3.1.1
[0.3.1.0]: https://github.com/laststance/gitbox/compare/v0.3.0...v0.3.1.0
[0.3.0]: https://github.com/laststance/gitbox/compare/v0.2.0...v0.3.0
