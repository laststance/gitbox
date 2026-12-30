# GitBox — Specification v1.5 (2026-12-28)

## 1) Product Overview

- **Language**: English
- **Landing Page**: Login/Sign-in buttons

### Navigation Flow

**Auth (GitHub OAuth)** → **Home (Boards)** → **Board (Kanban)** → **Project Note (dialog)**

### Main Screens

- **Repository Inbox** (`/inbox`) — Every GitHub repository of the user, with a stage for each (§3.14)
- **Focus Board** (`/focus`) — What to work on now, in four columns, with a warning above five (§3.15)
- **Project Cockpit** (`/cockpit`) — Next action, note and services of each repository on a board (§3.16)
- **Vigil** (`/vigil`) — Which repositories need a look and why, in five lanes (§3.17)
- **Command Palette (⌘K, or Search in the sidebar)** — Finds a repository on any board, and a command (§4.2)
- **Favorites** (`/boards/favorites`) — The boards with a star (§3.2)
- **Settings** (`/settings`) — Compact Mode, repositories on several boards, which pages of the sidebar are on, and which of them offer their onboarding (§5.4)
- **Shortcuts (?)**
- **Account** — Profile, statistics, connected AI agents, account deletion
- **Privacy Policy** (`/privacy`) — GDPR-compliant privacy policy
- **Terms of Use** (`/terms`) — Terms of service
- **MCP Server** (`/docs/mcp`) — Guide to the MCP server (§3.13), readable without an account
- **Connect an Agent** (`/oauth/consent`) — Where a user allows or denies an AI agent (§3.13)

### Tech Stack

| Category   | Technology                                           |
| ---------- | ---------------------------------------------------- |
| Framework  | Next.js 16 (App Router)                              |
| UI Library | React 19.3                                           |
| Language   | TypeScript 7 (strict, noUncheckedIndexedAccess)      |
| Styling    | Tailwind CSS 4 + shadcn/ui (OKLCH tokens)            |
| State      | Redux Toolkit + @laststance/redux-storage-middleware |
| Database   | Supabase (PostgreSQL + Auth + RLS)                   |
| Rich Text  | Plate.js (Platejs 53)                                |
| D&D        | @dnd-kit (core + sortable + modifiers)               |
| Onboarding | driver.js 1                                          |
| Testing    | Vitest 5, Playwright 1.66 (on Bun), Storybook 11     |
| Monitoring | Sentry 11                                            |
| Analytics  | Vercel Analytics                                     |
| Validation | Zod 4                                                |
| Hosting    | Vercel                                               |

---

## 2) Design System

### 2.1 Color & Typography Guide

#### Color System

- **OKLCH-based** scale with aligned lightness (L) values
- **Dark/Light mirror mapping** for consistent contrast
- **CSS variables** from shadcn/ui theme system (no hardcoded gray-\* classes in dark mode)
- Reference: [Harmonizer](https://harmonizer.evilmartians.com/)

#### Contrast Requirements

- **Body text**: **4.5:1 or higher** (WCAG AA compliant)
- **UI components/icons**: **3:1 or higher**
- Reference: [W3C WCAG 2.1](https://www.w3.org/TR/WCAG21/)

#### Typography

- **Base font**: **16px**
- Step: 1px increments (minimum 12px to recommended 28px)
- Source of truth: OKLCH palette (Tailwind tokens)

### 2.2 Design Tokens (14 Themes)

#### Token Set (Common Keys — CSS Variables)

```
--background              // Base layer
--column                  // The fill of a board's column, between the page and its cards
--card / --popover        // Elevated surfaces; a menu has the color of a card
--muted                   // Subtle backgrounds for secondary content
--border / --input        // Default borders / form input borders
--ring                    // Focus ring

--foreground              // Primary text
--muted-foreground        // Secondary text

--primary / --primary-foreground
--secondary / --secondary-foreground
--accent / --accent-foreground
--destructive / --destructive-foreground
--warning / --warning-foreground
--favorite / --favorite-foreground
--link                    // Text in the color of the theme
```

#### Light Theme (Recommended OKLCH Range)

- background L≈0.94, card L≈0.97, muted L≈0.91 (the theme Default: 0.95, 0.98, 0.92). A column takes the muted fill
- foreground contrast **4.5:1+**, muted-foreground **4.5:1+**
- primary/secondary/accent with saturation, **primary-foreground** always AA compliant (each theme sets its own)

#### Dark Theme (Recommended OKLCH Range)

- background L≈0.12, column L≈0.17, card L≈0.20, muted L≈0.24 (the theme Dark: 0.145, 0.185, 0.235, 0.30). A column has no border: its fill tells it from the page, and `surface-steps.test.ts` holds the steps
- foreground with **4.5:1+ contrast** via lightness difference
- primary with **elevated luminance** for button/selection visibility

#### Theme Names

- **Light:** Default / Sunrise / Sandstone / Mint / Sky / Lavender / Rose
- **Dark:** Dark / Midnight / Graphite / Forest / Ocean / Plum / Rust
- **System** (the default): follows the light or dark setting of the OS

---

## 3) Features

### 3.1 GitHub OAuth & Repository Addition

#### Specifications

- Combobox search (owner/repo, description), with a visibility filter (All, Public, Private)
- Batch addition / duplicate detection
- **Organization Filter**: Filter repositories by user/org (persisted to Redux/localStorage)
- **One repository, one card per user** ([#215](https://github.com/laststance/gitbox/issues/215)): a repository can sit on at most one of a user's boards, unless the user allows several. Identity is GitHub's repository id, and `owner/name` without regard to letter case. The database enforces both.
- **Repositories on Several Boards** ([#461](https://github.com/laststance/gitbox/issues/461)): a switch in the settings (5.4), off at first. With it on, the combobox offers the repositories of other boards among the rest, each with the names of its boards (`On Work, This Week`), and lists none as placed elsewhere. A board still holds a repository once. Each card has its own column and place; the note, links, comment and v1 plan are those of the repository, on every board. Removing a card, its column or its board leaves the other cards. Off again, all cards stay and can be dragged, moved and removed: only a new second card is refused. A repository with several cards is then listed once, for the first of its boards on `/boards`.
- **Already placed elsewhere**: the combobox lists repos held by another board (`On <board name>`) under their own heading, each with a link to its card there and **Move Here**, which moves the card to this board, instead of offering them. Repos on the current board stay hidden. Placements are fetched every time the combobox opens.
- **Repository memory** ([#216](https://github.com/laststance/gitbox/issues/216)): a repository keeps its note, links, comment and v1 plan when its card leaves the board (Remove from Board, Delete Column, Delete Board), and whether its card shows the comment. Added again, to any board, the card shows them at once. The combobox marks a repository on no board that has something saved: `Saved: note, 3 links, comment`, naming only the parts that exist ("1 link" in the singular). The mark is found by GitHub's id of the repository, and by name for a memory without one. A note or a comment counts when it holds more than whitespace, a link when it has a URL; a comment color or a hidden comment alone does not, and a v1 plan is not named. The marks are looked up with the placements; when that lookup fails the combobox shows no mark and still lists the placements. There is no screen that deletes a memory: to clear one, add the repository again, empty its note, links and comment, and press Clear v1 Plan in the card's menu. Deleting the account deletes every memory.
  - The card and its memory follow their repository through a rename or a transfer on GitHub ([#347](https://github.com/laststance/gitbox/issues/347), [#368](https://github.com/laststance/gitbox/issues/368)). They are known by GitHub's repository id. The card gets the new name when its repository is added under that name, or when another repository is added that has the old name now, and its memory gets the name in the same step. A card from before 2026-10-16 can be without an id: it gets the id and the new name once GitHub redirects its name, which GitBox asks for when the combobox opens or a repository is added, at most once an hour for each card GitHub finds a repository for
- **Panel**: the combobox panel is 480px wide. From 640px of window width it stands below the Add Repositories button and ends at the right edge of the header, so all of it is on the page; below 640px it spans the screen. It ends above the bottom edge of the window, however far down its button stands: its two lists give up height and scroll by themselves, and the search box and Cancel / Add stay in view. Where less than 26rem would be left below the button, the panel moves up over the header instead, as far as the top edge of the window; and it follows its button when the header changes while the panel is open (the sidebar opens, the title is edited)
- **Return to the requested page**: a visitor without a session who opens a link (a board, a card, a repository on Project Cockpit, Settings) goes to `/login?next=…` and lands on that page after GitHub. Without such a link a sign-in ends on `/boards`.
- **First Board auto-creation**: On sign-in, a user who has no board gets a board named "First Board" with the Software Release columns (`createFirstBoardIfNeeded` in the OAuth callback; the check and the write are one call of the `create_first_board_if_needed` database function, so two sign-ins at once make one board)
- **Column presets** ([#171](https://github.com/laststance/gitbox/issues/171)): `/boards/new` offers the columns a board starts with: Software Release, Web App (chosen at first), Electron Desktop, CLI Tool, Mobile and macOS with five columns each, Tiers with `Tier 1` to `Tier 4` for ranking repositories by importance, and No Columns, whose cards stand side by side

#### Acceptance Criteria

- No delay displaying candidates with 100+ repos
- D&D/Undo works smoothly
- Organization selection persists across sessions
- A repo held by another board cannot be added or moved in as a duplicate while Repositories on Several Boards is off; the UI names the holding board
- A board never holds two cards of one repository
- A repository removed from a board, or whose column or board was deleted, comes back with its note, links, comment and v1 plan when it is added again, whatever the letter case GitHub spells it in; the combobox marks it before that

### 3.2 Board (Kanban)

#### Specifications

- **Column = Status** (e.g., Suspend / Spec designing / Active / Completed)
- Column CRUD operations (2D grid layout: gridRow, gridCol)
- **Column Width Constraint**: CSS variable `--column-width: 320px`, `minmax(280px, var(--column-width))`
- **Column header**: the color, the name and the number of cards. It stays at the top while the board scrolls, for a column without cards too. The mouse and a finger drag the column by the whole header, the keyboard by a handle beside the color, which shows on hover and on focus and always on a touch screen
- **Board without columns** ([#214](https://github.com/laststance/gitbox/issues/214)): a board with one column shows its cards side by side over its whole width, as many in a row as fit with 280px each (one on a phone), and no name, color or menu of the column. The cards are in the order of the column. A drag, an undo, Add Repositories and Compact Mode work as in a column; a card that is dropped between cards or below a short one goes to the card nearest to the pointer. **Add Column** turns the board into columns again, and the first one shows its name. Move to Another Board and Move Here ask for no column of such a board, and the list of boards names none. An AI agent still sees the one column
- **The last column stays** ([#169](https://github.com/laststance/gitbox/issues/169)): it has no menu, and the database refuses to delete it for a page that is out of date, also when two tabs delete at the same moment (`delete_status_list`, [#451](https://github.com/laststance/gitbox/issues/451)). The confirmation of Delete Column says when one column will be left
- **Card**: the owner on a line of its own, the repository name, the description from GitHub, the v1 plan, the comment, and at the foot the buttons **Comment** (while there is none), **Note** and **v1 Plan** (while there is none)
- **Title of a card**: the owner and the name are one link, which opens in a new tab. It leads to the first saved link of the type `website`, else to the website given on GitHub, else to the GitHub page. A tooltip names the address. The website on GitHub is read when the card is added and with Refresh from GitHub
  - A card is dragged by its title too: a mouse that moves more than 8px or a finger that rests 200ms lifts the card, and the link stays closed then, also when Escape ends the drag. A press with Ctrl, Cmd, Shift, Alt or another button belongs to the link
  - **Set Website** in the card's menu opens a dialog with one field. Save stores the address as the first link of the type `website`, so the note dialog lists the same one. The line above the field says where an empty field leads: to the next such link, to the website on GitHub or to the GitHub page. An address needs `http://` or `https://` and may not hold a user name or a password. When another tab or an agent has saved another website since the dialog showed it, nothing is written: the dialog names that website, and the next Save replaces it. A save without an answer in 15 seconds is told in the dialog, with **Reload page**; the dialog cannot save again then
- **V1 plan**: a card whose repository has a v1 plan (3.13) shows what is left until v1, between the description and the comment. A card without one shows no block, and offers **v1 Plan** beside its Note button, which opens the dialog Add v1 Plan
  - **Draft**: `v1` with the badge `Draft`, the definition, the steps as plain lines, and **Approve**. A plan without steps says "No steps left". A step that is done already, kept when an approved plan was saved as a draft, is struck through
  - **Approved**: `v1 · 2 left`, the steps with tick boxes. A done step stays, struck through
  - **Ready**: `v1 · Ready to release` and **Mark v1 Done**, which needs no release: pressing it is the owner's own word. Unticking a step brings the plan back to approved
  - **Done**: one line, `✓ v1 done · Dec 28, 2026`, always with the year, and the link **Release** when an agent saved one. Its definition and its steps are read in the dialog below
  - The link **Proof** opens the CI run in the first three states, and in the same three a pencil button, **Edit v1 Plan**, opens the dialog below. **Edit v1 Plan** in the card's menu opens it in every state
  - **The dialog** (Add v1 Plan, Edit v1 Plan): the v1 definition with a character counter, three inputs for the steps (an empty one is no step), the proof link, and **State**: Draft, Approved or v1 done. State starts at the state of the plan (Draft for a new one), and **Save** stores the text in the state that is chosen, from any state to any other. Saved as Approved, a changed text or a reopened plan gets a new approval. Saved as v1 done, every step counts as done, and a plan that was done keeps its date and its release. Saved as Draft, the approval, the done date and the release go. A step keeps its done mark while its text stays, and the same text in the same state changes nothing. What is wrong stands under its input until it is right, and the first wrong input has the focus. While an input or the state differs from what the dialog opened with, Escape and a press outside leave it open; Cancel and Close close it. When the plan changes while the dialog is open, it says what is new (the definition, the steps, the proof link, the state), and Save replaces that plan. When the card has left the board, it says that Save may be refused
  - A press and a save send the plan the card shows, and the confirmation of Clear v1 Plan the plan it asked about. When the stored plan is another one, nothing is saved, a notice says that the plan has changed and the board is fetched again: the owner never approves, replaces or clears a plan the card did not show. After a press the card has the keyboard focus; after a save the dialog stays open and Save has it
  - One change at a time: the controls of the block, of the dialog, Edit v1 Plan and Clear v1 Plan wait for the answer, for 15 seconds at most. Then the control that was pressed has the keyboard focus again, or the card when that control is gone. A press without an answer by then gets the notice of a save without an answer (below). A save of the dialog without an answer is told in the dialog, which stays open with the text in it: **Reload page** has the focus there, and the message says to copy the text first. When the answer comes after all, the dialog says that the plan is saved
  - A plan an agent writes shows when the board is loaded the next time
  - **In Compact Mode** an approved plan is one button on the card, `v1 · 2 left` or `v1 · Ready to release`. A press opens the rest of the block on that card, a second press closes it. It stays open after a change made in it; that it is open is not stored. A draft is always whole, because it waits for Approve, and a done plan is one line already
- **⋯ (Overflow menu)**: Open on GitHub, Open in Project Cockpit, Refresh from GitHub, Set Website, Move to Another Board, Hide Comment or Show Comment, Edit v1 Plan, Clear v1 Plan and Remove from Board (see 4.1). Notes and links open from the card's Note button
- **A save without an answer**: a drag, an undo, a removal or a comment edit that gets no answer from the server within 15 seconds stays on screen until the board has been fetched again, which happens at once and a second time when the answer comes late. A notice says that the change could not be confirmed and offers **Reload page**
- **Back and Forward**: a board that the browser's Back or Forward button brings shows the cards, comments and v1 plans as they are stored. The page opens at once with what the app still has, and the board is read again behind it
- **Notifications**: a notification lies above an open dialog and can be used there: its buttons take a press of the mouse or a finger, and Alt+T leads the keyboard to it. A press on it and Escape on it leave the dialog open; after Escape the focus is back in the dialog
- **Favorites**: Add board to favorites (star icon on its card). **Favorites** in the sidebar opens `/boards/favorites`, which lists them. With Favorites turned off (5.4) the star is gone too, and the boards keep it
- **Board Subtitle**: Optional description below board title (max 100 chars, inline editable)
- **Inline Editable Header**: Board title and subtitle are click-to-edit (`InlineEditableText` component)
- **Names without a space**: a board name, a column name, a repository name, a subtitle or the title of the boards page that is one long word (snake_case, no hyphen) breaks where its line ends: in the header of a board, in a column header, on a card, on a board's card in the boards list, in a dialog and in the lists of boards and columns of the move dialog. The controls beside it stay in reach (the buttons of the board header, "Board options" among them, "Column options", the menu of a card, "Create Board"), and a dialog and its lists stay as wide as the screen on a phone. A select shows one line of the chosen name. An ordinary word is not broken to make room: a board name of one word that fits its card stays on one line there (it may run on under the star and the menu of the card), and so does a title of the boards page that fits the line
- **Boards page header**: the title and the subtitle are click-to-edit. From 640px on "Create Board" stands at the right end of their row; below 640px it stands under them, as the buttons of a board's header do
- **Board header**: **Add Repositories**, the main action, is the only filled button. **Add Column** stands beside it, and **Board options** (⋯) holds Board Settings, Copy Link and Refresh from GitHub. While GitHub is asked, the button turns into a spinner. When GitHub refuses the token of the user, the refresh of a board or of a card stops at that answer, says "Your GitHub sign-in has expired" and offers **Sign in again**, which leads back to the board ([#452](https://github.com/laststance/gitbox/issues/452)). On a phone it stands beside the title
- **Board Settings**: 3-tab dialog (General, Cards, Danger Zone), opened from Board options, which has the keyboard focus again when it closes. On a phone, where the dialog is as wide as the screen, tabs that do not fit in one row take a second row, so the dialog does not scroll sideways. The row of tabs is one stop for the Tab key; Left, Right, Home and End go through the tabs in the order of the page, and the panel follows. A tab is 44px high for a finger. The dialog opens with the focus in the board name
  - **General**: Rename board, subtitle edit form, "Show Subtitle" visibility toggle
  - **Cards**: Card display settings (description, comment, font size/weight)
  - **Danger Zone**: Delete board with confirmation. The cards go with the board; the notes, links, comments and v1 plans of their repositories are kept (see Repository memory in 3.1)
- **Copy Link** (in Board options): Copies the board's own address (`/board/<id>`, without a query), with a note that only the account that owns the board can open it
- **Move to Another Board**: Move repo cards between boards via dialog (DB RPC `move_card_to_board`). The card keeps its note, links, comment and v1 plan
  - The dialog can create the destination board: **New Board…** under the board selector, or the create form directly when the user has no other board. A board made there is one without columns
  - The dialog opens on the board the last move from this board went to, when that board is still offered (remembered in this browser). Without one it opens on the newest board
  - A board that has the repository already cannot be chosen and says "Already has this repository". When every other board has it, the dialog says so above the create form
  - The columns of the destination are listed in the order its board shows them, and the first one (the left-most of the first row) is selected until another is picked
  - While the move or a board creation waits for the server the dialog stays open and its controls are disabled. After 15 seconds without an answer it says that the outcome could not be confirmed and can be closed again. After every move that was not confirmed the board is fetched again, and the same move can be sent a second time without harm. That fetch does not wait for the request and can be too early to show the move, so the dialog offers **Reload page** next to the message of a move with an unknown outcome. A move the server itself could not confirm (the database gave it no answer) is shown the same way
  - A board creation that could not be confirmed is not sent a second time from the dialog, because the board may exist: **Reload boards** loads the list again and shows it. When the creation got no answer in 15 seconds its request is still running and that load would wait behind it, so **Reload page** takes the place of Reload boards
  - The keyboard focus is on the Board select once the boards are loaded, and after a request that did not go through on the control needed next (Move, the name field, Reload boards, Reload page)
- **Remove from Board**: Deletes the card after a confirmation. Its note, links, comment and v1 plan are kept and come back when the repository is added to a board again (see Repository memory in 3.1). The repository on GitHub is not affected
- **Delete Column**: Deletes the column and its cards after a confirmation that counts them. The notes, links, comments and v1 plans of their repositories are kept
- **Board list**: a board on `/boards` and `/boards/favorites` says how many repositories it holds, the day a card or a column last changed, and how many stand in each column (six columns at most, the rest as a number; empty ones are left out, and a board without columns names none). When the counts cannot be read it says the day it was made
- **Board D&D Reorder**: Drag & drop board cards on `/boards` page to reorder (position persisted to DB)
  - GripVertical drag handle, in the left padding of the card (visible on hover and on focus, always on a touch screen)
  - Optimistic UI with `useOptimistic` + `useState` dual pattern
  - DragOverlay for visual feedback during drag
  - Disabled on `/boards/favorites` (filtered view)

#### Acceptance Criteria

- Board = Status field basis
- D&D follows conventions ([GitHub Docs](https://docs.github.com/en/issues/planning-and-tracking-with-projects/))
- Favorites toggle reflects immediately
- Columns don't expand to fill available space (constrained to max width)
- Board card order persists after page reload (DB-backed position)
- A card moved to another board keeps its note, links, comment and v1 plan
- A card dragged to another column shows the v1 plan as it was changed on this page

### 3.3 Project Note (Rich Text Notes)

Full-featured WYSIWYG editor accessible from each RepoCard's Note button.

#### Specifications

- **Plate Editor**-based rich text editor (Platejs 53)
- **Fixed Toolbar**: Always-visible formatting toolbar (Bold, Italic, Headings, Lists, etc.)
- **Floating Toolbar**: Context toolbar on text selection
- **Slash Commands**: `/` input shows command menu (/h1, /code, /table, etc.)
- **Markdown Autoformat**: `# `→H1, `* `→bullet, `1. `→numbered, `> `→quote
- **Character count**: Maximum 20,000 characters, real-time display
- **Auto draft save**: Auto-save during editing (Redux + localStorage persistence). A draft is kept per account and repository until it is saved
  - The last keys are in it, too, when the page is reloaded, hidden or closed at once, and a draft that was saved is gone ([#438](https://github.com/laststance/gitbox/issues/438))
  - Tabs do not touch each other's drafts of other repositories, and a dialog that opens has the draft another tab stored. When two tabs type for the same repository, a reload of either shows its own text; the text typed last is the one that stays when the tabs are closed
  - A comment, a v1 plan or a link that is saved meanwhile does not touch the typed text, whoever saves it. The half of the draft the user left alone (the note or the links) shows what the server has
  - Paragraphs that were added after the saved note meanwhile, as an AI agent does (3.13), come after the typed text
  - When the note itself was changed elsewhere in another way, the typed text opens with the choice of the next point
- **Save** ([#425](https://github.com/laststance/gitbox/issues/425)): the dialog stays open until the server has answered and closes when the note is stored. It sends the note and the links it started from, so nothing that was saved elsewhere meanwhile is lost
  - Links that were added or removed on either side stay so, and paragraphs that were added after the saved note come after the typed text. The toast says so
  - When the note was changed in another way, nothing is written. The dialog says it and shows the typed text, with **Show the saved note** beside it; the same button, then **Show my text**, brings it back. The saved note is there to read and to copy from. Save stores the version on the screen. The same when the typed and the added text are too long together
  - A save that fails leaves the text in the dialog, with the reason above the buttons. The same after 15 seconds without an answer. Cancel works while a save runs; its result comes as a toast then
  - A text over the limit stays in the dialog and in the draft. The counter turns red, the dialog says how many characters are too many, and Save waits

#### Supported Formats

| Category   | Elements                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| **Block**  | Heading (H1-H6), Paragraph, Blockquote, Code Block, Table, Horizontal Rule                           |
| **List**   | Bullet List, Numbered List, To-do List                                                               |
| **Inline** | Bold, Italic, Underline, Strikethrough, Inline Code, Highlight, Subscript, Superscript, Keyboard Key |
| **Media**  | Link (URL embed)                                                                                     |

#### Data Format

- **Storage format**: JSON (Slate format)
- **Legacy support**: Auto-migration from plain text
- **Character calculation**: Extract text from JSON and count

#### Acceptance Criteria

- Keyboard shortcuts work (Cmd+B=Bold, Cmd+I=Italic)
- Slash commands insert blocks
- Markdown autoformat converts correctly
- Format preserved after save and reopen
- Data persists after page refresh

### 3.4 Project Info (Modal)

Accessible from all RepoCards. What it holds belongs to the repository, not to the card: it outlives the card and comes back with the repository (see Repository memory in 3.1).

#### Sections

1. **Comment** (inline comment, max 2,000 chars. Displayed on RepoCard. See 3.5)

2. **Links** (60 built-in link types + custom presets)
   - **Built-in Types**: 60 link types in 12 categories, and a 13th for the user's own
     - Hosting (Vercel, Netlify, Cloudflare, etc.)
     - Cloud (AWS Console, Google Cloud Console, Azure Console)
     - Database (Supabase, PlanetScale, Firebase, etc.)
     - Storage (AWS S3, Cloudflare R2, Cloudinary, etc.)
     - Auth (Auth0, Clerk, Kinde, etc.)
     - Email (SendGrid, Resend, Postmark, etc.)
     - Monitoring (Sentry, Datadog, Axiom, etc.)
     - Testing (Codecov, Chromatic, Argos CI)
     - Project (Jira, Linear, Notion, etc.)
     - Docs (Confluence, Figma, Storybook, Slack Channel)
     - Publishing (Website, npm, Chrome Web Store, App Store, etc.). The title of the card opens the first link of the type Website (3.2)
     - Payment (Stripe, Lemon Squeezy, Paddle, etc.)
     - Custom (user-created presets)
   - **Custom Presets**: User-defined link types (Lucide icon selection, stored in `user_link_presets` table)
   - **EditableUrlItem UI**: Inline editing component
     - **The typed address** ([#432](https://github.com/laststance/gitbox/issues/432)) is part of the draft with each key, and Save has it wherever the focus is. Enter, "Save URL" and leaving the row show it as a link again. Escape puts the address back that was there before and leaves the dialog open. "Delete" removes the row and gives the focus to the next one, to the one before when it was the last, or to "Add URL" when no link is left; "Undo" brings the row back with the typed address
     - **An address that is not valid** stays in its field with the reason, also while another row is edited and when the draft is opened again. **Save** of the dialog sends nothing then and gives that field the focus
     - **On a phone** (below 640px) the type stands above the address
     - **URL Validation**: Max 2083 chars, http/https only
     - **Debounced Validation**: 300ms delay for input validation
     - **Change the type while typing**: the address that is typed stays, and the field has the focus again
     - **Delete with Undo**: an address that is being typed in another row stays. The message "Link deleted" offers "Undo" for eight seconds, for the last deleted link, while the dialog is open

3. **Note** (rich text, max 20,000 chars. Edited with Plate Editor via NoteModal)

### 3.5 Comment on RepoCard (Inline Comment)

Display free-text status comments on RepoCard in Card-in-Card style.

#### Specifications

- **Inline display**: Show comment directly on RepoCard (no modal needed)
- **Card-in-Card UI**: Thin border and tinted background in the color of the comment
- **Full text display**: No truncation, card height expands with content
- **Inline editing**: Click to edit directly, 2,000 character limit
- **Closing the editor**: Enter, the check button and a click outside the editor save what was typed and close it; Escape closes it without a save. The click still does what it was made for: a click on Note opens the note. Text over the limit cannot be saved, so the editor stays open. A drag of a card, a finger that scrolls and a press on a notification leave it open too. After a click outside, the keyboard stays where the click put it; after the other three, it is on the comment. Text whose save was refused or got no answer stays in the editor, and is sent again the next time the editor is left or closed
- **Shown or hidden per card**: the board setting Inline Comment says whether cards show their comment, the button "Comment" of a card without one included. **Hide Comment** and **Show Comment** in a card's menu choose it for that repository alone, on a board that shows comments and on one that hides them. Hiding keeps the text and the color. A card put back to what the board says follows the board again
- **Color customization**: 8 colors available (primary/blue/green/amber/purple/rose/cyan/neutral)
- **Per-comment color**: Color stored per comment in `projectinfo.comment_color`
- **Actions menu**: Edit, Color and Delete, from a button on the comment (shown on hover and on focus, and always where the main pointer is a finger). The colors open on hover, on a click or a tap, and from the keyboard. Of the menu, only Edit opens the editor: neither its button nor Color, a color or Delete does

#### UI Wireframe

```
┌─────────────────────────────────────────┐
│ laststance                          ⋯  │
│ redux-vanilla                           │
│                                         │
│ [Unmaintained] 🍵 Zero Abstraction...  │  ← GitHub desc (optional)
│                                         │
│ ┌─────────────────────────────────────┐ │
│ │ npm release done, no feature        │ │  ← Comment
│ │ additions planned for now           │ │     Card-in-Card
│ │                            ✏️       │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ 📄 Note   ☰ v1 Plan                     │
└─────────────────────────────────────────┘
```

#### Board Settings

```typescript
interface BoardSettings {
  cardDisplay?: {
    showGitHubDescription: boolean // default: true
    showComment: boolean // default: true
    commentText: {
      fontSize: 'sm' | 'base' | 'lg' // default: 'sm'
      fontWeight: 'normal' | 'medium' | 'semibold' // default: 'normal'
    }
  }
  showSubtitle?: boolean // default: true — controls subtitle visibility in header
}
```

**Saving:** a save sends the settings the user changed and no other, and the database function `merge_board_settings(p_board_id, p_patch)` writes only those, on all three levels, in one statement. Two tabs that show the same board do not undo each other's choice. The function answers with the stored settings, and the board shows them, so a choice another tab saved appears with the next save. It fails when it changed no board. Save Settings without a change closes the dialog and sends nothing.

#### Data Model

| Column                      | Type    | Limit       | Description                                           |
| --------------------------- | ------- | ----------- | ----------------------------------------------------- |
| `projectinfo.comment`       | TEXT    | 2,000 chars | Inline comment                                        |
| `projectinfo.comment_color` | TEXT    | -           | 8 color choice (per-comment)                          |
| `projectinfo.show_comment`  | BOOLEAN | -           | Shown on its card; `NULL` follows the board's setting |

#### Acceptance Criteria

- Comment displays on RepoCard
- Full text display (no truncate)
- Toggle visibility in Board Settings, and for one card in its menu
- Inline editing with instant save
- A card without a comment has the small button "Comment" beside Note, and no box

### 3.6 Sidebar Collapse

#### Specifications

- **Toggle Button**: Button in the sidebar's header to expand/collapse: beside the name while the sidebar is expanded from 768px, in a row of its own under the logo as the 64px rail and as the sidebar that lies over the page
- **Expanded State**: Width 256px (w-64), full text display
- **Collapsed State**: Width 64px (w-16), icons only
- **Transition Animation**: 300ms ease-out width change below 768px; from 768px the width changes at once
- **Tooltips**: On collapse, tooltip on hover for each nav item (side="right")
- **State Persistence**: Persisted to localStorage via Redux Storage Middleware
- **Hydration Safety**: `useMounted()` guard pattern to prevent SSR mismatch

#### Technical Specifications

- **useSidebar Hook**: Mounted state management for hydration safety
- **CSS**: `transition-[width] duration-300 ease-out md:transition-none`
- **Responsive**: Below 768px the sidebar is the 64px icon rail at the left edge, whatever state is stored, and the page lies beside it. The toggle opens the full sidebar over the page, which keeps its place; the backdrop, Escape, a link of the sidebar, Search, Shortcuts and a second press on the toggle, which stays where it was in the rail, close it again. The sidebar is as high as the part of the screen that is in view. This opened state is not stored
- **SSR**: Renders expanded (default) state on server, applies persisted state after mount

#### Acceptance Criteria

- Instant state change on toggle button click
- Smooth animation below 768px
- All navigation functional when collapsed
- State persists after page reload
- Tooltips display correctly when collapsed
- No hydration mismatch errors

### 3.7 Account Management

#### Specifications

- **Profile display**: GitHub avatar, username, the day the account was linked
- **Statistics display**: Board count, card count
- **Connected agents**: the AI agents the user let use the MCP server (§3.13), newest first, with the day and a **Disconnect** button for each. Supabase Auth keeps the list. A disconnected agent is refused at its next call. The section says so when the list cannot be read; the rest of the page stays
- **Sign Out**: ends the session of this browser only. Other browsers and connected agents stay signed in
- **Account deletion**: Confirmation flow with "DELETE" input for complete account deletion

#### Acceptance Criteria

- Profile info correctly fetched from GitHub auth
- All related data deleted on account deletion
- Deletion confirmation requires exact "DELETE" match

### 3.8 Navigation Progress Bar

#### Specifications

- **Library**: `nextjs-toploader`
- **Style**: Algora-style green bar (`oklch(0.696 0.17 162.48)`)
- **Configuration**: Height 3px, no spinner, crawl enabled, speed 200ms
- **Z-index**: 9999 (above all content)

#### Acceptance Criteria

- Progress bar shows on page navigation
- Does not interfere with modal/dialog overlays

### 3.9 Error & Loading States

#### Specifications

- **Error Boundary** (`src/app/error.tsx`): Global error boundary with Sentry integration
  - "Try again" asks the server for the page again; "Go to Boards" leaves it. The same on every per-route error page, but on `/boards` the second button is "Reload page"
- **Global Error** (`src/app/global-error.tsx`): Root-level error boundary
- **Board Loading** (`src/app/board/[id]/loading.tsx`): Skeleton UI matching KanbanBoard layout
  - CardSkeleton, ColumnSkeleton components
- **Per-Route Boundaries**: These routes have a `loading.tsx` and an `error.tsx` of their own. A skeleton has the shape of its page, so nothing moves when the page is there
  - Routes: `/boards`, `/boards/favorites`, `/board/[id]`, `/inbox`, `/focus`, `/cockpit`, `/vigil`, `/settings`, `/account`. `/boards/new` has a `loading.tsx` and uses the error page of `/boards`
- **A read that failed is not an empty list**: when the boards, the favorites or the repositories cannot be read, the page shows its error page, not "No boards yet". `/account` stays and shows `–` for a number it could not read, because signing out, disconnecting an agent and deleting the account have to work without it

### 3.10 Rate Limiting

#### Specifications

- **Algorithm**: Sliding window, in-memory per-process
- **Scope of a count**: one server instance. Production runs many, so a client gets a multiple of the configured number through before it is refused. The edge limits have a shared count in production
- **Bypass**: Disabled in test mode (`APP_ENV=test`)
- **Edge**: The OAuth callback and the Sentry tunnel (`proxy.ts`) and `/api/csp-report` ask the Vercel Firewall in production. When it does not answer, and on local, a fixed window in memory counts. In test mode the OAuth callback is not counted; the other two are

#### Rate Limit Configuration

| Key                    | Max Requests | Window | Scope                           |
| ---------------------- | ------------ | ------ | ------------------------------- |
| `auth/callback`        | 10           | 1 min  | OAuth callback (edge)           |
| `signInWithGitHub`     | 10           | 1 hour | GitHub OAuth login              |
| `deleteAccount`        | 3            | 1 hour | Account deletion                |
| `githubApi`            | 30           | 1 min  | GitHub API proxy                |
| `addReposToBoard`      | 10           | 1 min  | Add repository                  |
| `batchDnD`             | 60           | 1 min  | D&D batch operations            |
| `boardCrud`            | 20           | 1 min  | Board CRUD                      |
| `projectInfo`          | 60           | 1 min  | Project info                    |
| `repositoryPortfolio`  | 60           | 1 min  | Stage, priority and next action |
| `refreshRepoMetadata`  | 10           | 1 min  | Refresh from GitHub, one card   |
| `refreshBoardMetadata` | 3            | 10 min | Refresh from GitHub, a board    |
| `mcpCall`              | 120          | 1 min  | Every MCP tool call             |
| `agentConnection`      | 20           | 1 min  | Allow, Deny, Disconnect         |
| `userSettings`         | 20           | 1 min  | User settings                   |
| `sentryTunnel`         | 120          | 1 min  | Error and CSP reports (edge)    |

#### Integration

- **Server Actions**: `withAuthResultRateLimit(key, action)` wrapper
- **Edge**: `allowSharedEdgeRequest(request, key, max, window, ruleId)` → HTTP 429, with `Retry-After: 60` from `proxy.ts`
- **Identifier**: User ID, or the client IP for a sign-in, the edge limits and the repository catalog of the combobox
- **Error**: `"Too many {description} requests. Please try again later."`

### 3.11 Security

#### Security Headers (next.config.ts)

| Header                                | Value                                                                        |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| `X-DNS-Prefetch-Control`              | `on`                                                                         |
| `Strict-Transport-Security`           | `max-age=63072000; includeSubDomains; preload`                               |
| `X-Frame-Options`                     | `SAMEORIGIN`                                                                 |
| `X-Content-Type-Options`              | `nosniff`                                                                    |
| `Referrer-Policy`                     | `strict-origin`                                                              |
| `Permissions-Policy`                  | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=()` |
| `Content-Security-Policy-Report-Only` | Report-only CSP (see below)                                                  |

#### CSP Directives (Report-Only)

```
default-src 'self'; script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com;
style-src 'self' 'unsafe-inline'; img-src 'self' https://avatars.githubusercontent.com https://github.com data: blob:;
connect-src 'self' https://*.supabase.co http://127.0.0.1:* https://api.github.com https://*.ingest.us.sentry.io https://vitals.vercel-insights.com;
font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none';
upgrade-insecure-requests; report-uri /api/csp-report
```

`/api/csp-report` takes the names of repositories out of a report and sends it on to the security endpoint of this app's Sentry project (`SENTRY_CSP_REPORT_URI`, derived from `SENTRY_DSN` in `src/lib/constants/sentry.ts`). `upgrade-insecure-requests` has no effect while the policy is report-only.

#### Names of Repositories in Reports

`/inbox`, `/focus` and `/cockpit` keep the search text and the open repository in the address, `/vigil` the open repository (§3.14 to §3.17), and the repository can be a private one. What GitBox reports about itself holds no such name:

- **Sentry** (errors, spans, logs, replays, CSP reports): addresses without query and hash, `/repos/[owner]/[repo]` for a request to GitHub, no label of a pressed element, no body of a request.
- **Vercel Web Analytics**: a page view counts the path only.
- **`Referer`**: the origin only, also for requests to GitBox itself.

#### Security Event Logging

Sentry-based audit trail via `logSecurityEvent()` (`src/lib/security-events.ts`).

| Event Type            | Level   | Trigger                                 |
| --------------------- | ------- | --------------------------------------- |
| `login_success`       | log     | Successful OAuth                        |
| `mcp_tool_call`       | log     | A tool of the MCP endpoint ran (§3.13)  |
| `login_failure`       | warning | Failed OAuth (code exchange error)      |
| `logout`              | info    | User-initiated sign out                 |
| `account_deleted`     | info    | Account permanently deleted             |
| `unauthorized_access` | warning | Unauthenticated route access (proxy.ts) |
| `rate_limited`        | warning | Request blocked by rate limiter         |

The level `log` is a Sentry log, found under Logs. The others are messages, which Sentry groups into issues. An event that happens each time the app works as intended is a log: as a message it makes an issue that grows with use.

#### XSS Prevention

- **Escaping**: Notes (Plate.js JSON) and comments are drawn as React elements, never as HTML. A link in a note accepts http, https, mailto and tel, a project link http and https
- **Board subtitle/title**: Server-side length validation; React escapes the text
- **Open Redirect**: `sanitizeNextPath` lets the OAuth callback redirect to a path of this app only
- **E2E Coverage**: `xss-smoke.spec.ts` verifies script injection is neutralized

### 3.12 Server Action Pattern

#### ActionResult\<T\> Discriminated Union

Standardized return type for client-consumed Server Actions (`src/lib/actions/types.ts`).

```typescript
type ActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: string; errorCode?: ActionErrorCode }

type ActionErrorCode =
  | 'GITHUB_TOKEN_MISSING'
  | 'GITHUB_SIGN_IN_NEEDED'
  | 'BOARD_CREATION_UNCONFIRMED'
  | 'MOVE_UNCONFIRMED'
  | 'CARD_NOT_FOUND'
  | 'MEMORY_NAME_TAKEN'
  | 'V1_PLAN_CHANGED'
  | 'WEBSITE_CHANGED'
  | 'PORTFOLIO_SAVE_UNCONFIRMED'
```

`error` is the sentence the user reads. `errorCode` is set only where the browser has to tell one failure from another, and the browser branches on the code, never on the sentence. It signs in again without asking (`GITHUB_TOKEN_MISSING`), or says that the sign-in with GitHub has expired and offers to sign in again (`GITHUB_SIGN_IN_NEEDED`, the refresh of a card). Or it treats the outcome as unknown: the board may exist, because the database gave the server no answer or one the server could not read (`BOARD_CREATION_UNCONFIRMED`), the card may have moved, because the database gave no answer (`MOVE_UNCONFIRMED`), or a stage, a priority or a next action may be stored, for the same reason (`PORTFOLIO_SAVE_UNCONFIRMED`). When the card the browser sent is gone, the Note dialog keeps the typed text and says to add the repository again (`CARD_NOT_FOUND`). When the v1 plan a card drew is not the stored one, nothing was written, and the browser says so and fetches the board again (`V1_PLAN_CHANGED`). The Set Website dialog says it when the websites it knew are not the stored ones (`WEBSITE_CHANGED`). `MEMORY_NAME_TAKEN` is for the MCP tools (3.13): the browser shows its sentence and does not read the code.

#### Auth Guard Wrappers (`src/lib/actions/auth-guard.ts`)

| Wrapper                     | Auth | Rate Limit | Returns                         |
| --------------------------- | ---- | ---------- | ------------------------------- |
| `withAuthResult()`          | Yes  | No         | `ActionResult<T>`               |
| `withAuthResultRateLimit()` | Yes  | Yes        | `ActionResult<T>` (recommended) |
| `withAuthRateLimit()`       | Yes  | Yes        | Throws on failure               |

### 3.13 MCP Server (Agent API)

`/api/mcp` exposes the board and project memory as an MCP (Model Context Protocol) server, so an AI agent can run first-party operations — "add the drinkgo repository to the Laststance board", "add the Supabase/Resend/Vercel dashboard URLs to its project note", "which repository is closest to v1?" — through the same invariants as the UI, not raw SQL.

#### Transport & Authentication

- **Endpoint**: `POST /api/mcp` — streamable-HTTP JSON-RPC (`tools/call`, `tools/list`, `initialize`). Stateless: every POST opens a fresh transport. GET/DELETE answer 405, matching the canonical stateless serving.
- **Who**: every GitBox user, each on their own boards. An agent signs in through the OAuth 2.1 server of Supabase Auth (authorization code with PKCE, dynamic client registration) and sends the access token it got as `Authorization: Bearer`.
- **Check**: `verifyAgentToken` (`src/lib/mcp/auth.ts`) looks at the token before MCP initialization, on every request. `getClaims` checks signature and expiry without asking Auth, and refuses a token without `client_id`, which is a browser's. `GET /oauth/userinfo` asks Auth whether the connection still stands, so Disconnect works at once and not when the token expires after an hour. `getUser()` would do today, but Auth has announced that `GET /user` will refuse agents.
- **Refusals**: 401 with `WWW-Authenticate: Bearer … resource_metadata="…"` when the caller has to sign in. 500 when Auth does not answer within 5 seconds: a 401 would make the agent drop its sign-in and ask its user again. 503 `MCP_DISABLED` when `GITBOX_MCP_GITHUB_TOKEN` is unset. Responses carry `Cache-Control: no-store`.
- **Metadata**: `/.well-known/oauth-protected-resource/api/mcp` (RFC 9728) names Supabase Auth as the place to sign in. Readable without a session and from other origins.
- **Client**: every call sends `Accept: application/json, text/event-stream`; the response frames the JSON-RPC result as SSE `data:`.
- **Identity**: all operations run as the user of the token on the service-role client — RLS does not apply, so every query re-applies the owner filter in code (`src/lib/mcp/tools.ts`, `src/lib/mcp/v1-tools.ts`). The token opens nothing else: tables, pages and Server Actions refuse it (§10, Row Level Security).
- **GitHub**: repositories are verified with `GITBOX_MCP_GITHUB_TOKEN` (a PAT of the server, shared by all users), never the cookie token. An agent adds **public repositories only**. A private one is refused in the words of one that does not exist, unless the user has a card of it already. Private repositories are added in the app; the other tools work on their cards.
- **Rate limiting**: `mcpCall` counts every tool call of a user over all agents. The write tools have the limits of the actions besides: `addReposToBoard` (add a repository), `projectInfo` (links, notes and the v1 plan), `boardCrud` (move a card). A hit answers `RATE_LIMITED`.
- **Audit**: every tool call logs a `mcp_tool_call` security event (`tool`, `userId`, `clientId`, `ok`, and `error` when the tool threw) as a Sentry log. A tool that throws also raises a Sentry issue, tagged `action: mcp.<tool>`.

#### Connecting an Agent

1. The agent calls `/api/mcp`, gets the 401, reads the metadata, registers with Supabase Auth and opens its sign-in in the browser.
2. Supabase Auth sends the browser to `/oauth/consent?authorization_id=…`. A signed-out visitor goes to `/login?next=…` first and comes back after GitHub.
3. The page shows the account, the name the agent gave itself (nobody checks it, and the page says so), where the answer goes, and what the tools can and cannot do. **Allow** and **Deny** are Server Actions; the browser then goes to the address of the agent. An agent that was allowed before is let in without a question.
4. A request that was used, has expired or was opened by another account first gets one sentence and no buttons.

The id of a request goes into a path at Supabase Auth, and the client library does not encode it, so `authorizationIdSchema` lets only letters, digits, `_` and `-` through. An address with a scheme that can run script is not opened.

**Settings.** `supabase/config.toml` (`[auth.oauth_server]`) for the local stack; for production **Authentication > OAuth Server** in the dashboard: switched on, path `/oauth/consent`, dynamic registration allowed. Supabase Auth has to be v2.198.0 or newer: since that version it refuses an agent's token at every endpoint that changes the account. Before it, an agent could set a password and sign in as the user.

#### Tools

| Tool                      | Purpose                                                                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_boards`             | Every board of the user, in display order.                                                                                                          |
| `list_columns`            | Status columns of one board (`board` = name or id).                                                                                                 |
| `list_repo_placements`    | Which board holds each repository card.                                                                                                             |
| `list_link_presets`       | Built-in link types + user-defined presets.                                                                                                         |
| `add_repository_to_board` | Verify a public repository via GitHub, then insert through `addRepositoriesToBoardCore`.                                                            |
| `add_project_links`       | Merge `{type,url}` links into project memory (dedupe by url, note preserved). The first of the type `website` is where the title of the card leads. |
| `append_project_note`     | Add plain paragraphs to the end of a repository's note.                                                                                             |
| `get_project_info`        | Read note, comment, links, v1 plan of a repository, and the board and column of each of its cards.                                                  |
| `move_card`               | Put a card at the end of a column (name or id), on its board or a named one. `from_board` picks the card of a repository on several.                |
| `list_v1_queue`           | Every repository with a card and a v1 plan, once, with its cards, closest to v1 first, done last.                                                   |
| `set_v1_definition`       | Write or clear the draft of a v1 plan.                                                                                                              |
| `check_v1_step`           | Tick or untick a step of an approved v1 plan.                                                                                                       |
| `mark_v1_done`            | Close a repository with no step left, with the link to its closing release.                                                                         |

`append_project_note` ([#345](https://github.com/laststance/gitbox/issues/345)) takes plain text: one paragraph for each line, Markdown stays as typed. No tool replaces or deletes text of a note. The answer says how many characters are left of the 20,000, and a text that does not fit is refused with `NOTE_TOO_LONG`. When the note ends with the same lines as plain paragraphs, nothing is added (`appended: false`), so a call can be repeated when its answer got lost. A note dialog that was opened before the call does not show the text, and Save keeps it (3.3).

`move_card` leaves a card that already is in the column where it is (`moved: false`), so a repeated call does not undo the order the owner gave the column.

#### V1 Plan

A **v1 plan** says when a repository is finished: a **v1 definition** (one sentence, what a user can do when it is v1) and at most three **steps** (what is left). It is kept on `projectinfo` (§6.1), so it stays when the card is removed. `readV1State` (`src/lib/utils/read-v1-state.ts`) is the one place that tells how far a repository is:

| State      | Row                                            | What a tool may do                                     |
| ---------- | ---------------------------------------------- | ------------------------------------------------------ |
| `none`     | No `v1_definition`                             | `set_v1_definition`                                    |
| `draft`    | Definition set, `v1_approved_at` is `NULL`     | `set_v1_definition` (rewrite, or clear with `null`)    |
| `approved` | Approved, 1 to 3 steps not done                | `check_v1_step`                                        |
| `ready`    | Approved, no step left, `v1_done_at` is `NULL` | `check_v1_step`, `mark_v1_done`                        |
| `done`     | `v1_done_at` is set                            | Nothing; `mark_v1_done` answers ok and changes nothing |

- **Approving is the owner's act.** No tool sets `v1_approved_at`, and no tool rewrites or clears a plan past `draft`, so an agent that drafts again never undoes an approval or a done date.
- **`set_v1_definition`** replaces the whole draft: every step starts not done, and a call without `proofUrl` removes the stored link. A plan without steps needs `proofUrl`, the CI run that built and tested the default branch. `definition: null` clears the draft and takes nothing else.
- **`check_v1_step` and `mark_v1_done`** take `approvedAt` as `get_project_info` answered it. When the owner approved another plan since, they refuse with `V1_PLAN_CHANGED`. A step is addressed by its text. `mark_v1_done` also takes `releaseUrl` and stores it.
- **The owner's changes on a card** (3.2) go through the same rules. The five Server Actions `approveV1Plan`, `writeV1Plan`, `checkV1Step`, `markV1Done` and `clearV1Plan` send the plan the card drew, and one that is not the stored plan is refused with `V1_PLAN_CHANGED`. "Mark v1 Done" on Focus Board (3.15) calls `writeV1Plan`.
- **`writeV1Plan`** stores what the owner typed in the state the owner chose, over a plan in any state. `draft` takes the approval, the done date and the release link away. `approved` sets a new approval and takes the other two away, so an agent that read the plan from before is refused, and a repeated `mark_v1_done` does not close a reopened plan. `done` marks every step done and keeps the dates and the release link a done plan has. A step keeps its done flag when its text stays. The same text in the same state writes nothing. An agent may rewrite a draft until the owner approves it.
- **Every write is conditional**: `src/lib/actions/v1-plan-core.ts` reads the row, checks the rule and updates only while `updated_at` is what it read (`changeRepositoryMemory`), up to three times. Then it answers `CONFLICT`. `add_project_links` and `append_project_note` write the same way.
- **Limits** (280 characters, 120 per step, 3 steps, 2,048 per link, `https` only) are checked by the schemas in `src/lib/validations/project-info.ts` and by the table.

#### Error Envelope

Tool failures answer `{ ok: false, code, error, hints? }` with `isError` set, so an agent self-corrects: `BOARD_NOT_FOUND` (with `availableBoards`), `AMBIGUOUS_BOARD` (with `matches`), `COLUMN_NOT_FOUND` (with `availableColumns`), `AMBIGUOUS_COLUMN` (with `matches`), `CARD_NOT_FOUND` (with `matches` when only `from_board` has no card), `AMBIGUOUS_CARD` (with `matches`), `INVALID_REPO`, `INVALID_LINK_TYPE`, `INVALID_LINK_URL`, `INVALID_NOTE_TEXT`, `NOTE_TOO_LONG` (with `charactersLeft`), `CONFLICT`, `RATE_LIMITED`, `OPERATION_FAILED`, `INTERNAL`.

`INTERNAL` and `CONFLICT` ask for the same call again. `OPERATION_FAILED` does not: a value, a constraint or a missing right that makes the database refuse a write would do so again. The reason goes to Sentry, not to the agent. Three exceptions say so in their hint: a move that could not be confirmed can be sent again, a repository GitHub did not confirm can be tried once more, and a name that is taken (below) can be freed by the user first. Text that PostgreSQL cannot store (U+0000, half of a surrogate pair) is refused before that, with the name of the argument.

The memory of a repository that was renamed can still have the name of the repository a tool is called for. The tool moves it to the name of its card, or to the one GitHub gives a repository without a card. The token of the server is not the user's, so a repository that GitHub does not call public counts as one it does not show. The answer is `OPERATION_FAILED` then, with the hint that a save of the note in the app can free the name: the app asks with the token of the user.

The v1 tools add `INVALID_V1_PLAN` (names every wrong argument), `V1_PROOF_REQUIRED`, `V1_NO_PLAN`, `V1_NOT_APPROVED`, `V1_PLAN_APPROVED`, `V1_PLAN_CHANGED` and `V1_ALREADY_DONE` (the last four with the stored plan in `v1`), `V1_STEP_NOT_FOUND` (with the `steps`) and `V1_STEPS_LEFT` (with the `steps` that are left).

#### Guide

`/docs/mcp` tells a reader how to connect an AI agent: the command that registers the server in Claude Code, signing in from the agent, Allow, requests to try, every tool, how to disconnect, what to do when something is refused, and what a GitBox of one's own needs. It opens without an account and is linked from the landing page's navigation and footer, from the account page, and from the sidebar, where it opens in a new tab: the page has no sidebar, and its link back leads to the landing page. A tool that is registered and not listed there fails a unit test.

#### Environment Variables

| Variable                  | Purpose                                                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `GITBOX_MCP_GITHUB_TOKEN` | Fine-grained PAT for repository verification, with Repository access "Public repositories". Unset: the endpoint answers 503. |

### 3.14 Repository Inbox

`/inbox` answers which of all repositories matter. It lists every repository the Add Repositories picker knows, on a board or not, and gives each one a stage. The first link of the sidebar by default (5.1) and "Go to Repository Inbox" in the command palette lead there. Sign-in still ends on `/boards`, unless another page was asked for first.

#### Words

- **Stage**: `Inbox`, `Active`, `Polish`, `Waiting`, `Someday`, `Paused`, `Maintenance`, `Done`, `Archived`. A repository without a row in `repository_portfolio` is in `Inbox`. A stage is kept in GitBox: nothing on this page writes to GitHub, and the menu says so. What GitHub calls archived is written "Archived on GitHub"
- **Priority**: `High`, `Normal`, `Low`. **Next action**: one sentence, 280 characters
- **CI**: what all checks and statuses of the last commit on the default branch say together (`statusCheckRollup` of GitHub): `CI failing`, `CI pending`, `CI passing`, `No CI`, or `CI unavailable` when GitHub does not say
- **Last human commit**: the newest commit on the default branch whose author is no bot, among the last 10. A bot has GitHub's mark `[bot]` in its name, its login or its address, or commits as `action@github.com`, `actions@github.com` or `github-actions@github.com`. A person who merges the pull request of a bot with a merge commit has committed, one who squashes it has not: the bot stays the author
- **Signals**: archived on GitHub, no push in 90 days, CI failing, open pull requests, open issues, and no next action in `Active`, `Polish` or `Waiting`
- **Health**: `Sleeping` (archived on GitHub or no push in 90 days), `Review` (another signal), `Clear`, and `Unknown` while the counts or CI of a repository without a signal are missing
- **Deployment**: a link of a hosting or cloud service, a link of the type `production` or `deployment`, else the website: the first link of the type `website`, else the one given on GitHub

#### The Page

- **Progress**: "6 of 240 out of Inbox", with a bar
- **Views** with counts: Inbox, Needs attention (a signal, and not in `Someday`, `Paused`, `Done` or `Archived`), All repositories, Active this month (a push in 30 days), Sleeping 90d+, No deployment, Maintenance. Another view ends the search and the filter
- **Search** over owner, name, description, language, topics, stage, next action and the names of its boards. Every word has to match. `/` leads to the field
- **Filter**: open PRs, open issues, forks, archived on GitHub, no description, private, public, or a stage (in All repositories). **Sort**: recently pushed, oldest push, needs attention, priority, name
- **Address**: `view`, `q`, `filter`, `sort` and `repo` (the open repository, `owner/name`). A reload and a shared link show the same
- **Rows**: 50, then "Show 50 more", which puts the focus on the first new row. The whole row opens the details
- **CI and last human commit in a row**: a badge "CI failing" behind the name, and nothing for the other states. Under "Pushed 2d ago" stands "Human commit 8mo ago" when it is a day or more older than the push and the two ages read differently, or "No human commit in the last 10": a push of a bot, or to another branch, makes a repository look fresher than it is. `Sleeping` and Active this month still go by the last push
- **Selection**: a checkbox for each row, and one for every match, also those that are not shown, 5,000 at most. "Move 3 to…" moves them with one request. Another view, search or filter clears the selection, another order does not
- **After a new stage** a row can leave the view. The focus then goes to the stage of the row that took its place, so a list can be sorted with the keyboard alone

#### Details Panel

Opens at the right edge, 576px wide, and covers a phone: stage, its boards with a link to the card on each ("On no board" without a card), health with its signals, counts, CI in every state, last push, last human commit, links to GitHub, README, Issues, Pull requests and the website (its first link of the type `website`, else the one given on GitHub), a form with next action and priority, and the v1 plan, links and note of the card. A repository without a card shows none of the last three, also when an earlier card left some behind. Escape, a press outside, Close and the link to the board ask "Discard your changes?" while the form holds something that is not saved. While it is being saved they do nothing: a refusal would find the typed text gone.

#### Loading

- The list waits for the catalog and the database only. The counts of open issues and pull requests come from GitHub's GraphQL API, 25 repositories in a request and 10 requests at once, and stream in behind the list in the same response. They also bring the last push, which is newer than the catalog of the day
- CI and the last human commit are a query of their own beside the counts, 15 repositories in a request and 17 requests at once. The counts do not wait for it
- Until the counts are there, Open PRs and Open issues show "Loading counts…". Needs attention, the view and the order, waits for CI too. A count that could not be read says "Counts unavailable" and is never a 0
- Without an answer about CI the list and the counts stay, and a line says "CI and last human commit unavailable for 5 repositories", with "Reload page". A repository of which GitHub left out the checks alone, because the token may not read them or by an error, says "CI unavailable" in its details and is not in that line. "Human commit unavailable" says that GitHub gave no answer, or did not name the author of a commit newer than any human one
- Without a GitHub token, or with one GitHub refuses, the page offers "Sign in" and leads back to `/inbox`

#### Saving

`saveRepositoryPortfolio(githubRepoIds, change)` stores the named fields of `change` (`stage`, `priority`, `nextAction`) for 1 to 5,000 repositories, all or none.

- A change shows at once, and the list is never locked. Saves are sent one after another, in the order they were made. Behind one without an answer the later ones wait, and a reload drops them
- Refused, or the connection broke off: the change goes, and what was there before shows again. A later change of the same repository stays
- Stored: "… moved to Active" with "Undo" for eight seconds, which brings back the stage each repository had
- No answer in 15 seconds: the change stays, with "Could not confirm that the change was saved" and "Reload page". A refusal that comes later still takes it back

### 3.15 Focus Board

`/focus` answers what to work on now. It is the second link of the sidebar by default, and "Go to Focus Board" in the command palette. The words, the details panel, loading and saving are those of Repository Inbox (§3.14).

A repository is on Focus Board when it has a card on a board, or when its stage is not `Inbox`. Without a card it says "On no board". A card whose repository GitHub does not return is left out, because there is nothing a stage could belong to, and a line under the columns says how many those are.

#### Columns

| Column  | Stages in it                        | Stage after a drop |
| ------- | ----------------------------------- | ------------------ |
| Now     | Active, Polish                      | Active             |
| Waiting | Waiting                             | Waiting            |
| Later   | Inbox, Someday, Paused, Maintenance | Someday            |
| Shipped | Done                                | Done               |

- `Archived` has no column: those stand in a closed list under the columns, "Archived · 3". A row opens the details, where the stage can be changed
- `Now` shows "3 / 5" and five marks. The number counts every repository in it, also those a search or a filter hides. The other columns count the cards they show
- Above five a message says "Now is 1 over the limit. Move 1 repository to Waiting or Later." It warns and refuses nothing
- Four columns beside each other from 64rem of content width, two rows of two from 36rem, one column below. The name of a column stays in sight while its cards scroll by

#### A Card

Owner and name, the next action or "Set next action", health, the badge "CI failing", last push, the last human commit where a row of Repository Inbox has it, priority, the stage where the column does not say it (`Polish`, `Inbox`, `Paused`, `Maintenance`), `Compare`, "Details", and one button for the next step: `Start` (to Active), `Polish` (Active to Polish), `Ship` (Polish to Done), `Reopen` (Done to Active). The whole card opens the details.

#### Moving a Card

- By the handle, with a mouse, a finger or the keyboard. A finger on the card itself scrolls the page
- Keyboard: Space or Enter picks a card up, an arrow key moves it to the next column in that direction, Space or Enter drops it, Escape or Tab puts it back. A screen reader hears the repository and the column
- A drop into the column a card stands in changes nothing and sends nothing: a card in `Polish` stays there. A drop far from every column puts the card back
- The card stands in its new column at once. For a mouse and a finger the page stays where it is, for the keyboard it scrolls to the card. Other cards can be moved meanwhile. A refused move puts its card back with the message of the server
- The focus goes with the card: after a button, a drop and a refusal it is on the same control. When a search hides the card there, it is on the search field

#### Shipping a Repository with a v1 Plan

A repository can ship without a v1 plan, and one that reached v1 can stay active, so the stage `Done` and a v1 plan that is done (3.13) never set each other.

- After `Ship` or a drag to Shipped, the message "… moved to Done" offers **Mark v1 Done** beside "Undo" when the repository has a card and its v1 plan is approved, with steps left or ready. Without a plan, with a draft, with a done plan and on no board it offers "Undo" only
- The message comes when the server has stored the move. A move that was refused or got no answer offers nothing
- The message of the next save takes its place, and the offer goes with it. The card on the board has the button too
- Mark v1 Done saves the plan as the v1 plan dialog does with the state v1 done: every step counts as done. "… marked v1 done" confirms it, and the stage stays
- A plan that changed since the move is refused: "The v1 plan has changed". Nothing is marked, the stage stays `Done`, and the page loads the current plan
- `Reopen` and "Undo" leave the plan alone.
- The two buttons stand under the text, 44px high for a finger

#### Search, Filter, Sort and Compare

- Search and sort as on Repository Inbox, sorted by priority at first, and a filter for one priority. `q`, `priority`, `sort` and `repo` stand in the address
- `Compare` takes two or three repositories. A bar at the bottom of the window says how many are picked, opens the comparison and clears it. Side by side: stage, priority, next action, health, last push, last human commit, CI, open issues and PRs, steps of the v1 plan. What is picked survives a search, a filter and a move, and ends when the user leaves the page

#### Data That Is Too Old

Back shows the page with the data it had before, and a visit can begin before a stage from Repository Inbox is saved. In both cases the page asks the server again, with what it has on the screen meanwhile.

### 3.16 Project Cockpit

`/cockpit` answers what a repository needs: its next action, its note and the services behind it, for every repository with a card on a board. "Go to Project Cockpit" in the command palette, the third link of the sidebar by default and "Open in Project Cockpit" in the menu of a card (4.1) lead there; a card on a board shows nothing of the page. The words are those of Repository Inbox (3.14).

#### The Page

- **Views** with counts: Active (`Active`, `Polish`, `Waiting`, `Maintenance`), Needs attention, All cards. The page opens on Active, or on All cards when nothing is active. That is decided once: a repository that is done leaves the view, and the view stays
- **Search** and **Sort** as in Repository Inbox, `Compare` as on Focus Board. `view`, `q`, `sort` and `repo` stand in the address
- **A card** for each repository: name, health, priority and next action or "Set next action", the state and the steps of the v1 plan (the state alone when it is done), the badge "CI failing", open issues and PRs, last push, the last human commit where a row of Repository Inbox has it, stage, `Compare`, **GitHub**, **Deploy** (or **Add deploy**) and **Note & links (2)**, the number of links. The whole card opens the details; "Set next action" and "Note & links" open them at that place
- **A card whose repository GitHub does not return** (deleted, out of the user's reach, or no answer) stands in All cards too: its name, the board it is on, and **Edit Note & Links**. So All cards leaves no card out. One of these stands there for each of its boards, any other repository once. Nothing else is known, so it has no stage
- **`?repo=<owner>/<name>`** opens the details, by the name GitHub uses now or the one the card has, in any letter case. A repository on no board gets a message with a link to Repository Inbox, and one GitHub does not return a message with a link to its card

#### Services

The details panel of Repository Inbox shows the links in groups, and the note, under "Note & links":

| Group      | Link types                                                                 |
| ---------- | -------------------------------------------------------------------------- |
| Deployment | Hosting, Cloud, `production`, `deployment`                                 |
| Database   | Database, Storage                                                          |
| Monitoring | Monitoring, Testing, `tracking`                                            |
| Design     | Figma, Storybook                                                           |
| Product    | Project, Docs, Publishing, Payment                                         |
| Other      | Auth, Email, and the types the user made, each with the label it was given |

The same rule says what a deployment is for **Deploy** and for the view No deployment of Repository Inbox: the first link of the group Deployment, else the website (3.14). A group without a link offers "Add link".

#### Note and Links

- "Edit Note & Links", "Add link" and "Add deploy" open the note dialog of the board (3.4), which reads the note each time it opens. A draft that was typed here is there on the board, and the other way around. The page shows the note the dialog has read
- A save shows the new note, links and number at once, and then what the server stored. When it is refused or breaks off, the old ones are back, the dialog says so and the typed text stays. When the note was changed elsewhere, that note is shown until the user has chosen in the dialog. Without an answer in 15 seconds the new ones stay, with "Reload page"
- Closing the dialog gives the focus back to the control that opened it, with the details still open. When that control is gone, because the link it added stands in its place, "Edit Note & Links" or "Note & links" of the card has it

### 3.17 Vigil

`/vigil` answers which repositories need a look, and which only look maintained. It took over the screen of [laststance/vigil](https://github.com/laststance/vigil), with live data and every owner. The fourth link of the sidebar by default and "Go to Vigil" in the command palette lead there. GitBox stores nothing for it.

#### Which Repositories

The catalog of Repository Inbox (3.14) without forks and without those archived on GitHub. A repository in the stage `Someday`, `Paused`, `Done` or `Archived` was set aside: it is quiet whatever its state is, also when GitHub does not answer for it.

#### Lanes

A repository stands in the first lane it matches. Its row names the others: "Also: CI blind".

| Lane                     | A repository matches when                                                                                           | Reason in the row                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Build red                | The checks of the last commit failed, or the newest completed run of a workflow that is no automation did           | "1 of 4 checks failing: lint", "E2E failing (schedule)"                                |
| Someone is waiting       | An open issue of an outsider has no comment of a maintainer, or an outsider has an open pull request                | "@somebody waiting 857d, 2 more", "1 outside pull request open"                        |
| Automation broken        | The newest completed run of a workflow GitHub starts itself (the event `dynamic`: Dependabot, for one) failed       | "Dependabot Updates failing 14d"                                                       |
| CI blind                 | Pushed to less than 90 days ago, and nothing checks the last commit, or a check has been pending for 2 days or more | "No CI", "Chromatic pending 284d"                                                      |
| Looks maintained — isn't | Pushed to less than 21 days ago, and the last real commit is 21 days old or older, or there is none in 13 weeks     | "Pushed 4d ago, last real commit 2mo ago", "Pushed 4d ago, no real commit in 13 weeks" |

- **Days** are full 24 hours before the page began to load
- **Failed**: the conclusion `FAILURE`, `TIMED_OUT` or `STARTUP_FAILURE`. When GitHub calls the checks failed and none of the first 100 has, the reason is "CI failing"
- **Runs of a workflow** are told apart by its name. Of the last 20 check suites of the last commit the newest completed one counts, whatever started it, so a run that failed says nothing once a later one has passed
- **Outsider**: a person who is no owner, member or collaborator of the repository. A bot and a deleted account wait for nothing. **Maintainer**: one of those three
- **Real commit**: not by a bot, no dependency update and no release (by its first line), and no part of a sweep, which is one first line in three or more repositories within 10 minutes. It is stricter than the last human commit of the other pages (3.14)
- **A repository without a commit** is quiet. GitHub gives the day it was made as its last push
- **Order**: what is most urgent over all lanes a repository matches comes first (`countPoints` in `src/lib/portfolio/vigil.ts`), then the name

#### The Page

- **Header**: "53 need attention · 171 quiet"
- **A row**: a mark for CI, owner and name, the 13 weeks, the reason, and the age of the last real commit or "No real commit". On a narrow page the weeks and the reason stand under the name. The whole row opens the details
- **13 weeks**: the oldest left, this week right. High for a week with a real commit, half as high for weeks in which only bots kept the repository alive, a thin line for weeks without work, nothing for weeks before the 100 commits that were read. A screen reader hears one sentence
- **An empty lane** stays and says what that means: "Every build is green". When a repository in a lane above matches it too, it says so in place of the good news: "The repository that matches is listed above"
- **Quiet**: one button under the lanes opens the list, by name
- **Details**: the panel of Repository Inbox with a part "Vigil", which names every lane the repository matches and why. A workflow that failed on a schedule leaves "CI passing" in the part "Health". A new stage moves the row at once. The focus then goes to the row that took its place
- **Address**: `repo` (the open repository, `owner/name`)
- **Keys**: `J` and `K` go to the next and the previous row, `Enter` opens its details, `E` opens and closes the quiet list (4.2)

#### Loading

- The list of repositories comes first. The answers about them are three queries side by side, 25 repositories in a request and 9 requests at once for each, and a fourth for the comments of the issues of outsiders. They stream in behind the page. Until then it says "Loading GitHub's answers…", and no lane is guessed
- Without an answer about a repository it stands in a lane when another answer puts it there. Else it is in no lane and not quiet, and a line says "GitHub did not answer for 5 repositories." with "Reload page". An empty lane that was read from the missing answer says "None among the repositories GitHub answered for"
- Without a GitHub token, or with one GitHub refuses, the page offers "Sign in" and leads back to `/vigil`

### 3.18 Onboarding

Repository Inbox, Focus Board, Project Cockpit, Vigil and Boards each have an onboarding: a few steps that point at parts of the page, on mock data the user can try them with ([#464](https://github.com/laststance/gitbox/issues/464)).

- **Beacon**: a blue dot with a pulse beside the title ("Play onboarding"). It is there for everyone until the onboarding is finished, also without a GitHub sign-in and without a board, and stands still when the user has asked for less motion. Nothing plays without a press
- **While it plays**: the page is shown with eight mock repositories on three mock boards, in the theme and the density of the user. Nothing is sent, the address stays, no toast appears, and no shortcut of the page or ⌘K answers. Only what a step points at can be pressed, and only where the step says so
- **Popover**: title, text, `1 of 5`, `Previous`, `Next` and a close button; on the last step `Again` and `Done`. A step the user can do moves on when it is done, and with `Next` as well. The arrow keys go through the steps
- **The end**: `Done`, the close button or Escape, which closes an open list first. The page of the user is back with its view, search, selection and place. The focus is on the beacon, or on the title without one. Back ends it too
- **Finished** means that the last step was shown. The beacon is gone then, for the account. `Again` starts over with the mock data as it was
- **In the settings** (5.4) a switch for each page brings its beacon back, or hides it without playing

| Page             | Steps | What the user can do                                             |
| ---------------- | ----- | ---------------------------------------------------------------- |
| Repository Inbox | 5     | Give `weather-widget` a stage                                    |
| Focus Board      | 5     | Press `Start`                                                    |
| Project Cockpit  | 4     | Press `Note & links`, which opens the details for the last step  |
| Vigil            | 5     | Press a row for every reason, and open the quiet list            |
| Boards           | 5     | Press the star. Without the page Favorites this step is left out |

---

## 4) Interactions

### 4.1 Overflow "⋯" Menu

Three-dot menu on each RepoCard opens "Overflow menu" for quick actions ([Material Design](https://m3.material.io/components/menus/guidelines))

#### Menu Items

```
Open on GitHub
Open in Project Cockpit // The details of this repository there (3.16)
Refresh from GitHub     // Reads the repository from GitHub again
Set Website             // Dialog with one field: the address the title of the card opens (3.2)
Move to Another Board   // Dialog with board selector; keeps the note, links, comment and v1 plan
Hide Comment            // Or Show Comment: for this repository only, whatever the board's Inline Comment says; keeps the text
Edit v1 Plan            // Only when the repository has a v1 plan, in every state; opens the v1 plan dialog
Clear v1 Plan           // Only when the repository has a v1 plan; destructive, confirmation dialog in every state
Remove from Board       // Destructive, confirmation dialog; deletes the card, keeps its note, links, comment and v1 plan for when it is added again
```

### 4.2 Shortcuts (Unified)

- `.` — Focused card's Overflow menu
- `Enter` — Open card
- `⌘K` / `Ctrl+K` — Command Palette: search repositories and commands. The row Search of the sidebar opens it too, which is the way on a phone
  - A repository is found by owner, name or the board that holds it, and opens that board at its card, also a second time from the board itself. The exact name comes first, then names that begin with the search. Eight are listed, and a line says how many there are. The board is named beside the repository, below 640px under it, so the name of the repository has the row to itself
  - While the repositories load, and when they could not be loaded, a line says so; the commands work all the same
  - Escape, `⌘K`, the page behind it and, on a touch screen or below 640px, a close button dismiss it. What opened it has the focus again
- `⌥T` / `Alt+T` — Go to the notifications, also from an open dialog
- `Z` — Undo last operation (not while a dialog, a menu, a list of options, the command palette or the Add Repositories panel is open, and not while the sidebar lies over the page on a phone)
- `G` then `B` — Go to Boards; `G` then `S` — Go to Settings; `N` — Create a new board. On the pages of a signed-in user, with the same exceptions as `Z`, and not while typing in a field
- `/` — Search the repositories, on Repository Inbox, Focus Board and Project Cockpit. With the same exceptions
- `J` and `K` — The next and the previous repository, `E` — The quiet repositories, on Vigil (3.17). With the same exceptions
- `Tab` — Focus navigation
- `Escape` — Close the topmost menu, list or dialog. In the Add Repositories panel the open list of organizations closes first, and the panel with the next press
- `?` — Shortcuts help

---

## 5) UI Specifications (Text Wireframes)

### 5.1 Sidebar (All Screens, Collapsible)

#### Expanded State (256px / w-64)

```
┌───────────────────────────────┐
│ [Logo] GitBox             [«]  │  ← Collapse toggle button, beside the name
│ ───────────────────────────── │
│ [🔍] Search               ⌘K   │  ← Opens the command palette (4.2)
│ [📥] Repository Inbox          │  ← Every GitHub repository (3.14)
│ [🎯] Focus Board               │  ← What to work on now (3.15)
│ [🧭] Project Cockpit           │  ← Every repository on a board (3.16)
│ [👁] Vigil                     │  ← Repositories that need a look (3.17)
│ [📋] Boards                    │  ← Marked on a board too
│ [⭐] Favorites                 │
│ ───────────────────────────── │
│ [⚙️] Settings                  │
│ [⌨️] Shortcuts                 │
│ [🔌] MCP Server           [↗]  │  ← Guide (3.13), in a new tab
│ [🎨] Theme            Sunrise  │  ← Global theme selector (14 themes + System)
│ ───────────────────────────── │
│ [👤] User name                 │  ← Account: profile, stats, deletion
│ [🚪] Sign Out                  │
└───────────────────────────────┘
```

#### Collapsed State (64px / w-16)

```
┌────────┐
│ [Logo] │
│ ────── │
│  [»]   │  ← Expand toggle button, in a row of its own under the logo
│ ────── │
│  [🔍]  │  ← Search (Tooltip: "Search")
│  [📥]  │  ← Repository Inbox (Tooltip: "Repository Inbox")
│  [🎯]  │  ← Focus Board (Tooltip: "Focus Board")
│  [🧭]  │  ← Project Cockpit (Tooltip: "Project Cockpit")
│  [👁]  │  ← Vigil (Tooltip: "Vigil")
│  [📋]  │  ← Boards (Tooltip: "Boards")
│  [⭐]  │  ← Favorites (Tooltip: "Favorites")
│ ────── │
│  [⚙️]  │  ← Settings (Tooltip: "Settings")
│  [⌨️]  │  ← Shortcuts (Tooltip: "Shortcuts")
│  [🔌]  │  ← MCP Server (Tooltip: "MCP Server")
│  [🎨]  │  ← Theme (Tooltip: "Theme: Sunrise")
│ ────── │
│  [👤]  │  ← Account (Tooltip: the user's name)
│  [🚪]  │  ← Sign Out (Tooltip: "Sign Out")
└────────┘
```

#### Specifications

| Item          | Expanded                       | Collapsed                    |
| ------------- | ------------------------------ | ---------------------------- |
| Width         | 256px (w-64)                   | 64px (w-16)                  |
| Text          | Full display                   | Hidden                       |
| Icons         | Left of text                   | At the same place            |
| Tooltip       | Toggle button only             | Right side on hover          |
| Toggle button | Icon, named "Collapse sidebar" | Icon, named "Expand sidebar" |

- **Rows**: all alike, 36px high (44px where a finger is the pointer), 14px text, 8px corners. Icons and texts each stand on one line, from the logo to Sign Out
- **Where the user is**: the row of the page is filled and carries `aria-current="page"`. A board and the page that creates one fill Boards (`aria-current="true"`), the account page fills the row with the user's name
- **Order of the page links**: Repository Inbox to Favorites, dragged into the order the user wants. A mouse presses a row and moves 8px, a finger rests on it for 200ms. With the keyboard Space lifts the row, `↑` and `↓` move it, Space or Enter drops it, Escape or Tab puts it back. It works in the open sidebar, in the rail and in the sidebar over the page on a phone. Search stays first, and the rows below the divider stay where they are
  - A click opens the page as before, and a press that became a drag opens none. Enter on a row at rest opens it
  - The order is kept in this browser, stays after a sign-out, as the theme does, and is there before the first paint. A page that came later stands behind the one it follows by default
- **Pages that are off** (5.4) have no row, and keep their place in the order for the day they are on again
- **Logo**: a link to the boards
- **Search**: the first row, a button. It opens the command palette (4.2) and shows `⌘K`, except on a touch screen
- **Colors**: those of the theme. The sidebar has the fill of a column

#### Animation

- **Transition**: `transition-[width] duration-300 ease-out md:transition-none`: below 768px only, from 768px the width changes at once
- **Icons**: stay where they are

### 5.2 Board (Kanban with Overflow Menus)

```
┌──────────────────────────────────────────────────────────────────────┐
│ AI Experiments         [ Add Repositories ] [ Add Column ] [⋯]       │  ← Click to edit title; Board options
│ Exploring ML workflows and tooling                                   │  ← Subtitle (click to edit, toggleable)
│                                                                      │
│ Pending 1              [⋯]       Planning 1             [⋯]          │  ← Stays at the top; Column options
│ ┌───────────────────────────┐   ┌───────────────────────────┐        │
│ │ octocat            [⋯]    │   │ octocat            [⋯]    │        │
│ │ repo-ml-lab               │   │ ui-research               │        │
│ │ "On hold this week"       │   │ Comment · Note · v1 Plan  │        │
│ │ Note · v1 Plan            │   │                           │        │
│ └───────────────────────────┘   └───────────────────────────┘        │
│ + Add Repositories              + Add Repositories                   │
│ ↑ drag to reorder (priority)     ← drag across lists to change status│
└──────────────────────────────────────────────────────────────────────┘
```

### 5.3 Project Info (Modal)

There is no dialog of this name. The note and the links are edited in NoteModal (5.5), the comment on the card (3.5) and the v1 plan in a dialog of its own (3.2).

### 5.4 Settings

```
┌───────────────────────────────────────────────┐
│ Settings                                      │
│ Each change is saved at once.                 │
│                                               │
│ Display                                       │
│ ┌───────────────────────────────────────────┐ │
│ │ Compact Mode                         (●  )│ │  ← Works the moment it is pressed
│ │ Reduce spacing and card sizes for more    │ │
│ │ content on screen. In this browser only.  │ │
│ └───────────────────────────────────────────┘ │
│ Boards                                        │
│ ┌───────────────────────────────────────────┐ │
│ │ Repositories on Several Boards       (●  )│ │  ← For the account (3.1)
│ │ Add a repository that is on another board │ │
│ │ already. Its note, links, comment and v1  │ │
│ │ plan are the same on every board. Turning │ │
│ │ this off keeps the cards you have.        │ │
│ └───────────────────────────────────────────┘ │
│ Pages                                         │
│ Turn off what you do not use. Saved for your  │
│ account.                                      │
│ ┌───────────────────────────────────────────┐ │
│ │ Repository Inbox                     (  ●)│ │
│ │ Focus Board                          (  ●)│ │
│ │ Project Cockpit                      (  ●)│ │
│ │ Vigil                                (  ●)│ │
│ │ Boards                               (  ●)│ │
│ │ Hides the link only. Sign-in still ends   │ │
│ │ there.                                    │ │
│ │ Favorites                            (  ●)│ │
│ │ Also hides the star on your boards.       │ │
│ └───────────────────────────────────────────┘ │
│ Onboarding                                    │
│ Show the button that plays it beside the      │
│ title of a page. Saved for your account.      │
│ ┌───────────────────────────────────────────┐ │
│ │ Repository Inbox                     (  ●)│ │
│ │ Focus Board                          (  ●)│ │
│ │ Project Cockpit                      (●  )│ │  ← Finished, or turned off
│ │ Vigil                                (  ●)│ │
│ │ Boards                               (  ●)│ │
│ └───────────────────────────────────────────┘ │
│ [ Back to Boards ]                            │
└───────────────────────────────────────────────┘
```

Every page beside the sidebar begins like this one: the title at the place and in the size of a board's title, one line under it, and at the end of the row what the page offers (Create Board, how many repositories are out of Inbox). Below 640px that stands under the texts.

**Theme** (via Sidebar):

- **Access**: Sidebar Theme dropdown. Its list opens beside the sidebar; in the sidebar that lies over the page below 768px it opens below its button, where all of it is on the screen
- **Scope**: App-wide (no board-specific settings)
- **14 themes + System**: Light 7 + Dark 7 + OS preference follow

**Display Settings**:

- **Compact Mode**: less space in and around the cards of a board, of the board list, of Focus Board and of Project Cockpit and in the rows of Repository Inbox and of Vigil, one line of the description instead of two, and the v1 plan as one button (3.2). It holds for this browser and is on the page before the first paint (`data-density` on `<html>`)

It is kept in Redux and localStorage (`@laststance/redux-storage-middleware`).

**Pages**: a switch for each page of the sidebar. Every page is on at first.

- **Off** takes every way to the page away: its row in the sidebar, its command in the palette, and the links to it (Open in Project Cockpit in the menu of a card, Open Repository Inbox on an empty Focus Board, Open it in Repository Inbox on Project Cockpit). `ShortcutsHelp` names no key of it
- **Its address** says "Focus Board is turned off. What you saved is kept." and leads to the settings. Nothing is loaded for it
- **Boards** loses its row only: `/boards`, the logo, `G` `B`, Go to Boards and the end of a sign-in stay
- **Nothing is deleted**: stages, notes and favorites are there again with the page. All six can be off; Search and Settings stay
- **Saved for the account** (`user_settings`, 6.1). The switch moves at once, the links follow when the server has answered. A refused save puts it back and says why. After 15 seconds without an answer: "Could not confirm that the change was saved", with Reload page. Another tab or browser shows the change after its next load
- When the settings cannot be read, every page is on
- On a page without the sidebar (the landing page, the documents) that is the first one of the visit, the palette knows no switches and names every page

### 5.5 NoteModal (Rich Text Editor)

````
┌───────────────────────────────────────────────────────────┐
│ Project Note                                          [×] │
│ Add notes and links for owner/repo-name. Your draft is    │
│ automatically saved.                                      │
│-----------------------------------------------------------│
│ Note                                                      │
│ ┌───────────────────────────────────────────────────────┐ │
│ │ [↶][↷] [+▾][Text▾] [B][I][U][S][<>][🖌️]                │ │ ← Fixed Toolbar
│ │ [1.][•][☐] [🔗][📊▾] [⇤][⇥]                            │ │   (wraps on a narrow screen)
│ └───────────────────────────────────────────────────────┘ │
│ ┌───────────────────────────────────────────────────────┐ │
│ │                                                       │ │
│ │  # Project Overview                                   │ │ ← H1 Heading
│ │                                                       │ │
│ │  This project uses **React** and _TypeScript_.        │ │ ← Bold, Italic
│ │                                                       │ │
│ │  ## Key Features                                      │ │ ← H2 Heading
│ │  • Authentication system                              │ │ ← Bullet List
│ │  • Dashboard with analytics                           │ │
│ │  • API integration                                    │ │
│ │                                                       │ │
│ │  ```typescript                                        │ │ ← Code Block
│ │  const config = { theme: 'dark' }                     │ │
│ │  ```                                                  │ │
│ │                                                       │ │
│ │  > Note: Deploy to production after testing.          │ │ ← Blockquote
│ │                                                       │ │
│ │  | Header 1 | Header 2 | Header 3 |                   │ │ ← Table
│ │  |----------|----------|----------|                   │ │
│ │  | Cell 1   | Cell 2   | Cell 3   |                   │ │
│ │                                                       │ │
│ │  Type / for commands, or start writing...             │ │ ← Placeholder
│ │                                                       │ │
│ │                              ───                      │ │ ← Resize handle
│ └───────────────────────────────────────────────────────┘ │   (drag bottom edge)
│                                                           │
│ Draft saved 10:30:00 AM                  1,234 / 20,000   │ ← Auto-save Status, Character Count
│                                                           │
│ Links                                         [ Add URL ] │ ← Links (3.4)
│ [ Vercel          ▾ ] https://app.example.com     [✏️][×] │
│                                                           │
│                              [ Cancel ]  [ Save ]         │
└───────────────────────────────────────────────────────────┘
````

**Editor visibility & height**:

- The editor is there at once and has the cursor, for an empty note too. The dialog is 720px wide at most.
- Dragging the editor's **bottom-edge handle** (or ArrowUp/ArrowDown on it) resizes between 160px and 70vh; the height is persisted globally (`settings.noteEditorHeight`, default 400px).

#### Toolbar Buttons

| Icon     | Function                                    | Shortcut                           |
| -------- | ------------------------------------------- | ---------------------------------- |
| ↶        | Undo                                        | Cmd+Z                              |
| ↷        | Redo                                        | Cmd+Shift+Z                        |
| +▾       | Insert                                      | -                                  |
| Text▾    | Turn into (Heading 1-6, lists, code, quote) | Cmd+Option+1 to 6 for the headings |
| **B**    | Bold                                        | Cmd+B                              |
| _I_      | Italic                                      | Cmd+I                              |
| <u>U</u> | Underline                                   | Cmd+U                              |
| ~~S~~    | Strikethrough                               | Cmd+Shift+X                        |
| `<>`     | Inline Code                                 | Cmd+E                              |
| 🖌️       | Highlight                                   | Cmd+Shift+H                        |
| 1.       | Numbered List                               | -                                  |
| •        | Bullet List                                 | -                                  |
| ☐        | To-do List                                  | -                                  |
| 🔗       | Link                                        | Cmd+K                              |
| 📊       | Table                                       | -                                  |
| ⇤ ⇥      | Outdent, Indent                             | Shift+Tab, Tab                     |

---

## 6) Data Model

### 6.1 Database Tables (Supabase)

```sql
-- Board: Kanban Board
board {
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  name text NOT NULL,                          -- not empty (CHECK)
  subtitle text,                               -- Optional description (max 100 chars, CHECK board_subtitle_length)
  is_favorite boolean NOT NULL DEFAULT false,  -- Favorite board
  position integer NOT NULL DEFAULT 0,         -- Board order for D&D reordering on /boards
  settings jsonb DEFAULT '{}',                 -- Board-level settings (cardDisplay, showSubtitle), written through merge_board_settings only
  created_at, updated_at,
  UNIQUE (id, user_id)                         -- board_id_user_id_key, the target of repocard_board_owner_fkey
}

-- StatusList: Kanban Column (Grid layout support)
statuslist {
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES board ON DELETE CASCADE,
  name text NOT NULL,                  -- not empty (CHECK)
  color text DEFAULT '#6B7280',        -- #RRGGBB or NULL (CHECK statuslist_color_hex)
  order integer NOT NULL DEFAULT 0,
  grid_row integer NOT NULL DEFAULT 0, -- 2D grid row position, 0 to 999 (CHECK statuslist_grid_position_bounds)
  grid_col integer NOT NULL DEFAULT 0, -- 2D grid column position, 0 to 999 (same CHECK)
  created_at, updated_at,
  UNIQUE (id, board_id)                -- statuslist_id_board_id_key, the target of repocard_status_board_fkey
}

-- RepoCard: GitHub Repository Card
repocard {
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES board ON DELETE CASCADE,  -- (board_id, user_id) references board (id, user_id) ON UPDATE CASCADE (repocard_board_owner_fkey)
  status_id uuid NOT NULL REFERENCES statuslist ON DELETE CASCADE,  -- (status_id, board_id) references statuslist (id, board_id) (repocard_status_board_fkey); a column that holds cards cannot change boards
  repo_name text NOT NULL,  -- neither name holds a slash (CHECK repocard_owner_name_no_slash)
  repo_owner text NOT NULL,
  order integer NOT NULL DEFAULT 0,
  meta jsonb DEFAULT '{}',  -- GitHub API metadata cache (stars, language, etc.), max 8,192 bytes (CHECK repocard_meta_display)
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users ON DELETE CASCADE,  -- always the board owner (trigger set_repocard_user_id)
  github_repo_id bigint,  -- Id GitHub gives the repository. NULL: a card from before 2026-10-16 that is not confirmed
  github_identity_checked_at timestamptz,  -- When GitHub last confirmed a card without an id, or a refresh of any card last brought no new data
  created_at, updated_at,
  UNIQUE (board_id, repo_owner, repo_name),                  -- unique_repo_per_board
  UNIQUE (board_id, lower(repo_owner), lower(repo_name)),    -- repocard_unique_repo_name_per_board
  UNIQUE (board_id, github_repo_id)                          -- repocard_unique_github_repo_per_board, where the id is set
  -- One board for a repository of a user, until user_settings.allow_repository_on_several_boards is on (#461):
  -- the trigger check_other_cards_of_repository refuses a second card with 23505. It also keeps a name to one repository
}

-- ProjectInfo: Extended Project Details
projectinfo {
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users ON DELETE CASCADE,
  repo_owner text NOT NULL,  -- neither name holds a slash (CHECK projectinfo_owner_name_no_slash)
  repo_name text NOT NULL,
  repo_key text GENERATED ALWAYS AS (lower(repo_owner) || '/' || lower(repo_name)) STORED,
  -- one row per user and repository (projectinfo_unique_repo_per_user, #216): it stays when the card goes.
  -- A card reads it through projectinfo(repocard), a computed relationship: repocard(..., projectinfo(...)).
  -- RLS: a user reads and writes their own rows, and writes one without a GitHub id only for a repository that has a card of theirs.
  github_repo_id bigint,  -- The id of its card, unique per user where it is set. The trigger keep_memory_with_card
  -- keeps it and the name equal to those of the card (#347)
  links jsonb DEFAULT '{}',  -- {type, url}[] - 59 built-in types
  note text,  -- Rich text (Plate Editor): text max 20,000 chars, stored document max 2,000,000 (CHECK note_length_check)
  comment text,  -- Inline comment (max 2,000 chars)
  comment_color text DEFAULT 'primary',  -- CHECK IN ('primary','blue','green','amber','purple','rose','cyan','neutral')
  show_comment boolean,  -- Whether a card shows the comment. NULL: as the board setting Inline Comment
  -- The v1 plan of the repository. The table refuses a bad plan whoever writes it (checks projectinfo_v1_*).
  v1_definition text,  -- What a user can do when the repository is v1, one sentence (max 280 chars, stored trimmed). NULL: no plan
  v1_steps jsonb NOT NULL DEFAULT '[]',  -- {text, done}[] - at most 3, text max 120 chars and stored trimmed, no two with the same text
  v1_proof_url text,  -- https link to the CI run that built and tested the default branch (required without steps), max 2,048 chars
  v1_release_url text,  -- https link to the closing release, max 2,048 chars
  v1_approved_at timestamptz,  -- NULL: the plan is a draft
  v1_done_at timestamptz,  -- Needs the approval and no step left
  created_at, updated_at
}

-- RepositoryPortfolio: What a user decided about a GitHub repository (#376)
repository_portfolio {
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users ON DELETE CASCADE,
  github_repo_id bigint NOT NULL,  -- Id GitHub gives the repository (above 0): the row stays after a rename, a move or a removal from the board
  stage text NOT NULL DEFAULT 'Inbox',  -- CHECK IN ('Inbox','Active','Polish','Waiting','Someday','Paused','Maintenance','Done','Archived')
  priority text NOT NULL DEFAULT 'Normal',  -- CHECK IN ('High','Normal','Low')
  next_action text NOT NULL DEFAULT '',  -- max 280 chars
  created_at, updated_at,
  PRIMARY KEY (user_id, github_repo_id)
  -- A repository without a row is in the stage Inbox. RLS: a user reads and writes their own rows; anon has no right.
  -- src/lib/portfolio/model.ts holds the same values.
}

-- UserLinkPresets: User-defined Link Types
user_link_presets {
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  label text NOT NULL,      -- Display label, 1 to 50 chars (CHECK user_link_presets_label_length)
  value text NOT NULL,      -- Programmatic value, kebab-case (CHECK user_link_presets_value_format)
  icon text DEFAULT 'Link', -- Lucide icon name
  created_at, updated_at,
  UNIQUE (user_id, value)   -- user_link_presets_user_value_unique
}

-- UserSettings: Per-user Page Customization
user_settings {
  user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  boards_page_title text,     -- Custom /boards page title (NULL = default)
  boards_page_subtitle text,  -- Custom /boards page subtitle (NULL = default)
  show_inbox, show_focus, show_cockpit, show_vigil, show_boards, show_favorites
    boolean NOT NULL DEFAULT true,  -- Which pages of the sidebar are on. One column each, so two tabs do not undo each other
  show_onboarding_inbox, show_onboarding_focus, show_onboarding_cockpit, show_onboarding_vigil, show_onboarding_boards
    boolean NOT NULL DEFAULT true,  -- Whether the page offers its onboarding (#464)
  allow_repository_on_several_boards boolean NOT NULL DEFAULT false,  -- Whether a repository may have a card on several boards
  created_at, updated_at
}

-- View saved_repository_mark: what is saved (has_note, link_count, has_comment) for a repository of the user
-- without a card, by github_repo_id and name. The Add Repositories picker reads it, with the rights of the caller.
```

### 6.2 Frontend State (Redux + localStorage)

```typescript
// Settings Slice (Persistence: localStorage)
interface SettingsState {
  theme: ThemeType // 14 themes + system (ThemeId | 'system')
  compactMode: boolean
  organizationFilter: string // AddRepositoryCombobox filter ('all' or org login)
  sidebarCollapsed: boolean // Sidebar collapse state (default: false)
  sidebarPageOrder?: string[] // The page links in the order of the user, by id. Missing until one was moved
  moveDestinationByBoard?: Record<string, string> // Source board id → destination of the last move from it (Move to Another Board opens on it)
  noteEditorHeight: number // Height of the note editor in px (default: 400)
}

// Board Slice (not persisted: the board on screen; the server sends it with every page and it is replaced when a board opens)
interface BoardState {
  statusLists: StatusListDomain[]
  repoCards: RepoCardForRedux[]
}

// Board Sync Slice (not persisted: pending saves and refetches of the board on screen, src/lib/redux/slices/boardSyncSlice.ts)

// Page Switches Slice (not persisted: the pages that are off and those that offer their onboarding, as the server last said)
interface PageSwitchesState {
  latest: {
    offPageIds: string[]
    onboardingPageIds: string[]
    at: number
  } | null // The answer with the later time counts
}

// Portfolio Slice (not persisted: changes since the app was loaded, drawn over what the server sent)
interface PortfolioState {
  saves: PortfolioSave[] // Oldest first
}

// Draft Slice (Persistence: localStorage; what this tab typed is in its sessionStorage too)
interface DraftState {
  notes: Record<string, DraftNote> // Map of <user id>/<owner>/<name> -> DraftNote
}

interface DraftNote {
  repoKey: string // Same as the key of the map
  content: string // Rich text JSON string
  links: ProjectLink[] // Draft links
  lastModified: number // Timestamp
  base?: { note: string; links: ProjectLink[] } // What the server had when it was typed
}
```

### 6.3 RepoCard Meta (GitHub API)

```typescript
// Fetched from GitHub API, cached in repocard.meta JSONB column
interface RepoCardMeta {
  stars?: number
  updatedAt?: string
  visibility?: 'public' | 'private' | 'internal'
  language?: string
  topics?: string[]
  description?: string
  githubId?: number // GitHub repo id from GitHub's own answer. Older cards can lack it
}
```

---

## 7) Quality Assurance

### 7.1 Accessibility & Visual Tests (Automated)

- Compute **contrast** from the colors of the 14 themes and the two system defaults (`src/tests/unit/styles/`)
- Standards: small text 4.5:1, UI 3:1
- **`pnpm test` fails if not met**, in CI too
- Reference: [Deque University](https://dequeuniversity.com/rules/axe/4.8/color-contrast)

### 7.2 Performance Requirements

- No delay displaying candidates with 100+ repositories
- D&D/Undo operations work smoothly
- Column width constrained (no expansion to fill available space)

### 7.3 Code Quality

- `noUncheckedIndexedAccess` enabled in tsconfig
- `fallow dead-code` for dead code detection, on every pull request
- ESLint with `react-you-might-not-need-an-effect` plugin
- Storybook for component-level testing & visual review
- `failOnFlakyTests: true` in Playwright config (strict reliability enforcement)
- E2E timeout: 30 seconds for a test (the default of Playwright); a few slow ones ask for more
- Assertion-based waits in E2E tests. `waitForTimeout` is left in four specs (a resting finger, a touch drag, the note editor, the link check)

### 7.4 Security

- Rate limiting on sign-in, the repository catalog, the MCP tools and the Server Actions that write (not `signOut`), and on `/auth/callback`, the Sentry tunnel and `/api/csp-report`
- Security headers: HSTS, CSP (report-only), X-Frame-Options, X-Content-Type-Options, Referrer-Policy (strict-origin), Permissions-Policy
- Security event audit trail via Sentry (`logSecurityEvent()`)
- GitHub token cookie kept for 30 days, cleared when the Add Repositories picker gets a 401. A sign-in replaces it
- Build-time guards prevent test env vars (`APP_ENV=test`, `NEXT_PUBLIC_ENABLE_MSW_MOCK=true`) in Vercel deployments

---

## 8) Acceptance Criteria (Integrated)

### Common

- **Overflow menu** opens with the shortcut (`.`) on the focused card
- The Note modal (notes and links) opens from the Note button of every RepoCard, and with Enter on the focused card

### Accessibility

- All 14 themes meet **4.5:1** for body text, **3:1+** for UI elements (includes automated tests)
- The keyboard focus stays on the board when a dialog opened from a card's menu closes: on the card after Cancel, and after Move to Another Board or Remove from Board on the next card of the column (the card above when it was the last one, the column's "Add Repositories" button when it was the only one). The same holds when a move without a confirmation went through all the same and the card is gone by the time its dialog is closed

---

## 9) Implementation Phases

### Phase 1: Basic Features (MVP) ✅

- Board/Kanban basic features
- GitHub OAuth & Repository addition
- Project Info (Notes, Links)

### Phase 2: Full Version ✅

- 14 theme support (Light 7 + Dark 7)
- Comment on RepoCard feature
- Account management (profile, stats, deletion)
- Favorites feature
- Sidebar collapse

### Phase 3: Polish & Infrastructure

- Navigation progress bar ✅
- Error boundaries & loading states ✅
- Column width constraint ✅
- Dark theme neutral color fix (OKLCH CSS variables) ✅
- Hydration safety (useMounted pattern) ✅
- E2E migration to real Supabase DB ✅
- Dead code cleanup (Knip) ✅
- noUncheckedIndexedAccess strict typing ✅
- Board D&D reorder on /boards page ✅
- Theme CSS variables validation script ✅
- RLS re-enabled with optimized policies ✅
- Rate limiting on auth and API endpoints ✅
- Security headers (CSP, HSTS, Permissions-Policy) ✅
- Security event logging via Sentry ✅
- ActionResult\<T\> discriminated union for Server Actions ✅
- Per-route loading.tsx and error.tsx boundaries ✅
- CalVer release workflow (GitHub Releases) ✅
- failOnFlakyTests enforcement in Playwright ✅
- Component decomposition (Landing, AddRepositoryCombobox) ✅
- Inline editable board title and subtitle ✅
- Board subtitle edit form and visibility toggle in Board Settings ✅
- XSS prevention (http(s) links only, open redirect protection) ✅
- Inline editable boards page header with DB persistence ✅
- user_settings table for per-user page customization ✅
- Move to Another Board feature (dialog with board selector) ✅
- Auth guard unification (withAuth removed, 3 wrappers remain) ✅
- NoteModal decomposition (NoteSection, LinkManager, useNoteModalDraft) ✅
- KanbanBoard God Component decomposition into focused hooks ✅
- Postgres best practices hardening migration ✅
- 404 page, empty states, and hover state UX improvements ✅
- Toast feedback for silent success operations ✅

---

## 10) Platform Requirements

### 10.1 Web Fundamentals (PWA & Meta)

#### Open Graph / Twitter Card

Social media preview images and metadata.

| Item             | File                          | Size     |
| ---------------- | ----------------------------- | -------- |
| OG Image         | `src/app/opengraph-image.tsx` | 1200×630 |
| Twitter Card     | `src/app/twitter-image.tsx`   | 1200×600 |
| Favicon          | `src/app/icon.svg`            | SVG      |
| Apple Touch Icon | `src/app/apple-icon.tsx`      | 180×180  |

#### Metadata Configuration

```typescript
// src/app/layout.tsx
export const metadata: Metadata = {
  title: {
    default: 'GitBox - GitHub Repository Manager',
    template: '%s | GitBox',
  },
  description: 'Manage GitHub repositories in Kanban board format',
  applicationName: 'GitBox',
  keywords: ['GitHub', 'Kanban', 'Repository', 'Project Management', 'Developer Tools'],
  openGraph: { ... },
  twitter: { card: 'summary_large_image', ... },
}
```

#### PWA Manifest

`src/app/manifest.ts` enables PWA installation (dynamic manifest generation).

### 10.2 Hosting (Vercel)

#### Project Configuration

| Field          | Value                                  |
| -------------- | -------------------------------------- |
| Dashboard      | https://vercel.com/laststance/gitbox   |
| Project ID     | `prj_M4T9K5HjwFx0e9PIueEhOFn1UmUM`     |
| Team           | `laststance`                           |
| Production URL | `https://gitbox-laststance.vercel.app` |

#### Environment Variables

| Environment | Variables                                                                                                                                                               |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production  | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (prod), `NEXT_PUBLIC_SITE_URL`, `GITBOX_MCP_GITHUB_TOKEN`, `SENTRY_AUTH_TOKEN` |
| Preview     | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (prod)                                                                                                      |
| Development | `.env` with the local Supabase credentials                                                                                                                              |

### 10.3 Backend (Supabase)

#### Environment Separation

| Environment | Supabase Project                           | Purpose                            |
| ----------- | ------------------------------------------ | ---------------------------------- |
| Local       | `http://127.0.0.1:54321` (Docker)          | Local dev (`localhost:3008`)       |
| E2E tests   | `http://127.0.0.1:24321` (Docker)          | Local E2E runs (`localhost:3108`)  |
| Production  | `https://zfcwvzazzzsefbkztsyp.supabase.co` | Production and preview deployments |

#### GitHub OAuth Configuration

The local stack and the production project each use their own GitHub OAuth App, because their callback URLs differ:

| Setting                | Local                                     | Production                                                  |
| ---------------------- | ----------------------------------------- | ----------------------------------------------------------- |
| GitHub OAuth App       | `GitBox Local Dev`                        | `GitBox Tokyo`                                              |
| Authorization callback | `http://127.0.0.1:54321/auth/v1/callback` | `https://zfcwvzazzzsefbkztsyp.supabase.co/auth/v1/callback` |

#### Local Supabase + GitHub OAuth Setup

Supabase CLI reads environment variables from `supabase/.env` (NOT root `.env`):

```bash
# supabase/.env
GITHUB_CLIENT_ID=your_client_id
GITHUB_CLIENT_SECRET=your_client_secret
```

#### Redirect URLs (Supabase Auth)

```toml
# supabase/config.toml
[auth]
additional_redirect_urls = ["http://localhost:3008/auth/callback", "http://127.0.0.1:3008/auth/callback"]
```

Production keeps its own list in the Supabase dashboard.

#### Migration Workflow

1. Create migration: `supabase migration new <description>`
2. Write SQL in `supabase/migrations/YYYYMMDDHHMMSS_<description>.sql`
3. Test locally: `pnpm db:reset` applies every migration to a fresh local database
4. Merge to `main` → Production deploys via GitHub Actions

The workflow (`.github/workflows/supabase-production.yml`) installs a pinned Supabase CLI version. The pin and the local CLI are raised together.

#### RLS (Row Level Security)

All tables have RLS enabled. Users can only access their own data: by `user_id`, and columns and cards by the `user_id` of their board.

A token with the claim `client_id` was issued to an OAuth client (an AI agent) and not to a browser. It opens no table: each one has the restrictive policy `<table>_refuses_oauth_clients`, which is added to the other policies with AND. The web app treats such a token as no session (`isAgentSession` in `src/lib/auth/is-agent-session.ts`), in `src/proxy.ts`, in `getCachedClaims` and in `GET /api/auth/github/refresh`. The MCP server is the one place meant for it; it works with the service role, which policies do not apply to.

---

## 11) Drag & Drop Specification

### 11.1 Technical Constraints

#### What a Drag Listens For

The board's sensors listen for mouse, touch and key events, not for pointer events (`OwnElementMouseSensor`, `OwnElementTouchSensor` and `OwnElementKeyboardSensor` in `src/lib/utils/own-element-sensors.ts`). @dnd-kit never reads `event.isTrusted`: a drag starts from a mouse press that travels more than 8px, from a finger that rests 200ms without moving more than 6px, and from Space or Enter.

| Event Source                                      | D&D Works                   |
| ------------------------------------------------- | --------------------------- |
| Real user interaction                             | ✅ Works                    |
| Playwright CDP helper (`e2e/helpers/cdp-drag.ts`) | ✅ Works                    |
| Playwright `page.mouse` (down, move in steps, up) | ✅ Works                    |
| A finger through `Input.dispatchTouchEvent`       | ✅ Works                    |
| Mouse events that a script dispatches             | ✅ Lift the card            |
| Pointer events that a script dispatches           | ❌ Ignored: nothing listens |
| Claude Chrome MCP `left_click_drag`               | ❌ Recorded as not dragging |

**E2E Testing**: A drag and drop uses the Playwright CDP helper (`e2e/helpers/cdp-drag.ts`), which moves in steps and pauses before it releases. `page.mouse` sends its events through the same protocol, so a press that it moves in steps is a drag too (`what-starts-a-drag.spec.ts`). A finger that rests is sent with `Input.dispatchTouchEvent`: `tap()` lifts at once. @dnd-kit starts to listen for the keys of a keyboard drag in a timeout of its own, so a test lets one timeout of the page pass between the key that lifts and the next key

#### What Starts a Drag

A card and a column header are picked up by a press or a key on themselves: a mouse that moves more than 8px while it is down, a finger that rests 200ms, or a key: Space on a card, Space or Enter on a column. The keys of a column belong to the handle in its header, a button of its own. A card is one stop of the Tab key, and Enter there opens the note. Two things take presses and keys of their own and never pick them up:

- A menu or a dialog of the card or the column. It is drawn elsewhere on the page, and React hands its events up to the element that rendered it all the same.
- A button, a link or a field inside the card or the header, such as "Open note" and "Column options". With @dnd-kit's own sensors a mouse that slipped more than 8px on "Open note", a finger that rested 200ms on it and Enter on it picked the card up, and the note did not open. The open comment editor counts as a whole (`data-no-drag`): its counter and the space around its field are neither a field nor a button.

The three sensors of the board ask `mayStartDrag` (`src/lib/utils/may-start-drag.ts`) before they start. A comment is no button in this sense, although a click opens its editor: it is most of a card's surface, and a card is picked up there as anywhere else.

#### A Cancelled Drag

Escape cancels a drag, and so do a window that is resized or hidden during the drag and a touch that the browser takes over. Nothing is saved, and the board leaves the state of the drag: the drop zones of a column drag (new row, empty places) go away. @dnd-kit reports a cancelled drag to `onDragCancel` and not to `onDragEnd`, so the board keeps no copy of what is dragged: `KanbanDragChrome` reads `useDndContext().active`, and the drop zones go when @dnd-kit clears it.

### 11.2 Card Drag & Drop

#### 11.2.1 Same Column Card Reorder

```
┌──────────────┐         ┌──────────────┐
│ In Progress  │         │ In Progress  │
│┌────────────┐│  drag   │┌────────────┐│
││ Card A     ││ ───┐    ││ Card B     ││
│├────────────┤│    │    │├────────────┤│
││ Card B     ││ <──┘    ││ Card A     ││ ← Swapped
│├────────────┤│         │├────────────┤│
││ Card C     ││         ││ Card C     ││
│└────────────┘│         │└────────────┘│
└──────────────┘         └──────────────┘
```

| Item          | Value                                                  |
| ------------- | ------------------------------------------------------ |
| Status        | ✅ Implemented                                         |
| E2E Coverage  | ✅ Covered (`should reorder cards within same column`) |
| Server Action | `batchUpdateRepoCardOrders()`                          |
| CDP Helper    | `cdpCardDragAndDrop()`                                 |

#### 11.2.2 Cross-Column Move

```
┌──────────────┐  ┌──────────────┐         ┌──────────────┐  ┌──────────────┐
│ In Progress  │  │ Review       │         │ In Progress  │  │ Review       │
│┌────────────┐│  │              │  drag   │              │  │┌────────────┐│
││ Card A     ││ ─┼──────────────┼───►     │              │  ││ Card A     ││
│└────────────┘│  │              │         │              │  │└────────────┘│
└──────────────┘  └──────────────┘         └──────────────┘  └──────────────┘
```

| Item          | Value                                               |
| ------------- | --------------------------------------------------- |
| Status        | ✅ Implemented                                      |
| E2E Coverage  | ✅ Covered (`should move card to different column`) |
| Server Action | `updateRepoCardPosition()`                          |
| CDP Helper    | `cdpCardToColumnDragAndDrop()`                      |

### 11.3 Column Drag & Drop

#### 11.3.1 Column Swap (Position Exchange)

```
Row 0: [ A ] [ B ] [ C ]    →    Row 0: [ B ] [ A ] [ C ]
         ↓___↑                           (A and B swapped)
        drag A → B
```

| Item          | Value                                              |
| ------------- | -------------------------------------------------- |
| Status        | ✅ Implemented                                     |
| E2E Coverage  | ✅ Covered (grid position verification, drag exec) |
| Server Action | `swapStatusListPositions()`                        |
| CDP Helper    | `cdpColumnDragAndDrop()`                           |
| Note          | The column under the pointer is the target         |

#### 11.3.2 NewRowDropZone (New Row Creation)

```
Row 0: [ A ] [ B ] [ C ] [ D ]
                    ↓ drag down
         ┌─────────────────────────────┐
         │ Drop column here to         │  ← NewRowDropZone
         │ create new row              │
         └─────────────────────────────┘
                    ↓
Row 0: [ A ] [ B ] [   ] [ D ]
Row 1: [ C ]                           ← New row created
```

| Item          | Value                            |
| ------------- | -------------------------------- |
| Status        | ✅ Implemented                   |
| E2E Coverage  | ✅ Covered                       |
| Server Action | `updateStatusListPosition()`     |
| CDP Helper    | `cdpColumnToNewRowDragAndDrop()` |

#### 11.3.3 ColumnInsertZone (Empty Slot Insert)

```
Row 0: [ A ] [   ] [ B ] [ C ]
               ↑
         drag A → empty slot
               ↓
Row 0: [   ] [ A ] [ B ] [ C ]    (Only A changes its place)
```

| Item          | Value                              |
| ------------- | ---------------------------------- |
| Status        | ✅ Implemented                     |
| E2E Coverage  | ✅ Covered                         |
| Server Action | `batchUpdateStatusListPositions()` |
| CDP Helper    | `cdpColumnToInsertZone()`          |

#### 11.3.4 Same Row Horizontal Move

Achieved via ColumnInsertZone or Column Swap

#### 11.3.5 Vertical Column Swap (Cross-Row Position Exchange)

```
Row 0: [ A ] [   ] [   ]         Row 0: [ B ] [   ] [   ]
Row 1: [ B ] [   ] [   ]   →     Row 1: [ A ] [   ] [   ]
         ↓___↑                           (A and B swap rows)
        drag A → B
```

**Precondition**: Multi-row configuration after moving column to Row 1+ via NewRowDropZone

| Item          | Value                                              |
| ------------- | -------------------------------------------------- |
| Status        | ✅ Implemented                                     |
| E2E Coverage  | ✅ Covered                                         |
| Server Action | `swapStatusListPositions()`                        |
| CDP Helper    | `cdpColumnDragAndDrop()`                           |
| Note          | Row position exchange between same gridCol columns |

#### 11.3.6 Diagonal Column Swap (Cross-Row/Col Position Exchange)

```
Row 0: [ A ] [   ] [   ]         Row 0: [   ] [   ] [ B ]
Row 1: [   ] [   ] [ B ]   →     Row 1: [ A ] [   ] [   ]
         ↘_________↗                     (A and B swap diagonally)
        drag A → B
```

| Item          | Value                                    |
| ------------- | ---------------------------------------- |
| Status        | ✅ Implemented                           |
| E2E Coverage  | ✅ Covered                               |
| Server Action | `swapStatusListPositions()`              |
| CDP Helper    | `cdpColumnDragAndDrop()`                 |
| Note          | Both gridRow and gridCol fully exchanged |

### 11.4 Board Card Drag & Drop

#### 11.4.1 Board Card Reorder on /boards Page

```
┌───────────────┐  ┌───────────────┐         ┌───────────────┐  ┌───────────────┐
│ Board A    [≡] │  │ Board B    [≡] │  drag   │ Board B    [≡] │  │ Board A    [≡] │
└───────────────┘  └───────────────┘   →     └───────────────┘  └───────────────┘
       ↓_______________↑                        (A and B swapped, position persisted)
```

| Item          | Value                                                                              |
| ------------- | ---------------------------------------------------------------------------------- |
| Status        | ✅ Implemented                                                                     |
| E2E Coverage  | ✅ Covered (`board-dnd.spec.ts` - 4 tests)                                         |
| Server Action | `updateBoardPositions()`                                                           |
| CDP Helper    | `cdpBoardDragAndDrop()`                                                            |
| Sensors       | MouseSensor (distance: 8), TouchSensor (delay: 200), Keyboard                      |
| Collision     | `closestCenter` + `restrictToWindowEdges`                                          |
| State         | `useState`, put back on an error (`useOptimistic` serves rename, delete, favorite) |
| Note          | Disabled on `/boards/favorites` (filtered view)                                    |

### 11.5 Previously Unimplemented Features

#### 11.5.1 Column Auto-Height (Height Auto-Expansion)

| Item         | Value                                                                           |
| ------------ | ------------------------------------------------------------------------------- |
| Status       | ✅ Implemented (2025-12-28)                                                     |
| E2E Coverage | ✅ Covered (`kanban-auto-height.spec.ts` - 11 tests)                            |
| Files        | `KanbanDragChrome.tsx`, `SortableColumn.tsx`, `StatusColumn.tsx`, `cdp-drag.ts` |
| Method       | CSS Grid `minmax(min-content, auto)` + height constraint removal                |

### 11.6 E2E Test Coverage Requirements

| Test Name                    | Status                                                         |
| ---------------------------- | -------------------------------------------------------------- |
| Card: Column display         | ✅ Added (`should display cards in columns`)                   |
| Card: Cross-column move      | ✅ Added (`should move card to different column`)              |
| Card: Same column reorder    | ✅ Added (`should reorder cards within same column`)           |
| Card: statusId update        | ✅ Verified in above tests                                     |
| Column: Grid position verify | ✅ Added (`should have correct initial column grid positions`) |
| Column: Swap operation       | ✅ Added (`should execute column drag operation successfully`) |
| Column: Vertical Swap        | ✅ Added (2 tests in `board-column-swap-two-rows.spec.ts`)     |
| Column: Diagonal Swap        | ✅ Added (3 tests in `board-column-swap-two-rows.spec.ts`)     |
| Column: NewRowDropZone       | ✅ Added (7 test cases in `column-drop-zones.spec.ts`)         |
| Column: ColumnInsertZone     | ✅ Added (5 test cases in `column-drop-zones.spec.ts`)         |
| Column: Auto-Height          | ✅ Added (`kanban-auto-height.spec.ts` - 11 tests)             |
| Column: Width constraint     | ✅ Added (`kanban-column-width.spec.ts` - 4 tests)             |
| Board: D&D reorder           | ✅ Added (`board-dnd.spec.ts` - 4 tests)                       |
| Board: DB persistence        | ✅ Added (position verified after reload)                      |

### 11.7 CDP Drag Helper List

```typescript
// e2e/helpers/cdp-drag.ts
export async function cdpDragAndDrop(
  page,
  sourceSelector,
  targetSelector,
  options?,
)
export async function cdpColumnDragAndDrop(page, sourceId, targetId, options?)
export async function cdpCardDragAndDrop(page, sourceId, targetId, options?)
export async function cdpCardToColumnDragAndDrop(
  page,
  cardId,
  columnId,
  options?,
)
export async function cdpColumnToNewRowDragAndDrop(
  page,
  columnId,
  row,
  options?,
)
export async function cdpColumnToInsertZone(page, columnId, row, col, options?)
export async function cdpBoardDragAndDrop(
  page,
  sourceBoardId,
  targetBoardId,
  options?,
)
```

---

## 12) Testing Infrastructure

### 12.1 Unit Tests

- **Runner**: Vitest 5 + happy-dom
- **Coverage**: @vitest/coverage-v8
- **React Testing**: @testing-library/react + @testing-library/user-event

### 12.2 E2E Tests (Hybrid Architecture)

- **Runner**: Playwright 1.66 on Bun 1.5.0. The app under test runs on Node
- **Database**: Real local Supabase (not mocked), on a stack of its own (`gitbox-e2e`, `scripts/e2e-stack.sh`). The development stack and its data are not touched
- **GitHub API**: MSW mocking (stability for external API)
- **Auth**: Pre-authenticated via `e2e/auth.setup.ts`
- **D&D**: CDP-based helpers (`e2e/helpers/cdp-drag.ts`)
- **DB Reset**: before each run, by `scripts/e2e.sh` and `scripts/e2e-parallel.sh`. Runs of several checkouts wait for each other
- **Workers**: 1 (for database state consistency)
- **Timeout**: 30 seconds for a test, 5 seconds for an expect (the default)
- **Flaky Tests**: `failOnFlakyTests: true` (strict enforcement; 2 retries in CI, none locally)
- **Waits**: assertion-based patterns (`expect().toPass()`, `waitFor`); `waitForTimeout` in four specs only

### 12.3 Storybook

- **Version**: Storybook 11 (@storybook/nextjs-vite)
- **Addons**: a11y, docs, vitest, chromatic, mcp
- **MSW**: msw-storybook-addon for API mocking

### 12.4 E2E Test Spec Files

| Category   | File                                       | Description                                  |
| ---------- | ------------------------------------------ | -------------------------------------------- |
| Kanban D&D | `kanban-dnd/card-dnd.spec.ts`              | Card drag & drop                             |
| Kanban D&D | `kanban-dnd/column-dnd.spec.ts`            | Column swaps within a row                    |
| Kanban D&D | `board-column-swap-two-rows.spec.ts`       | Column swaps between rows                    |
| Kanban D&D | `column-drop-zones.spec.ts`                | New row and empty cells for a dragged column |
| Kanban D&D | `what-starts-a-drag.spec.ts`               | Menus and buttons do not start a drag        |
| Kanban D&D | `back-after-drag.spec.ts`                  | Back after a drag keeps the new column       |
| Kanban D&D | `refused-undo.spec.ts`                     | Z again after an undo that was refused       |
| Kanban     | `kanban-basic.spec.ts`                     | Basic kanban operations                      |
| Kanban     | `kanban-scroll.spec.ts`                    | Scroll behavior                              |
| Kanban     | `kanban-auto-height.spec.ts`               | Column auto-height                           |
| Kanban     | `kanban-column-width.spec.ts`              | Column width constraint                      |
| Kanban     | `kanban-column-edit.spec.ts`               | Column edit operations                       |
| Kanban     | `board-card-grid.spec.ts`                  | Cards of a board with one column             |
| Kanban     | `cards-menus-column-header.spec.ts`        | Handle, focus ring, 44px menu items          |
| Kanban     | `board-without-columns.spec.ts`            | The last column, and a board that lost all   |
| Kanban     | `default-columns-once.spec.ts`             | Default columns and first board made once    |
| Kanban     | `delete-column-data-access.spec.ts`        | What `delete_status_list` does by itself     |
| Kanban     | `refresh-from-github.spec.ts`              | A refresh with a token GitHub refuses        |
| Kanban     | `board-surfaces.spec.ts`                   | Edges, column names that stay, Compact Mode  |
| Kanban     | `control-heights.spec.ts`                  | 36px icon buttons                            |
| Kanban     | `keyboard-shortcuts.spec.ts`               | Shortcuts of the app and of a card           |
| Kanban     | `column-color-data-access.spec.ts`         | Column colors the table refuses              |
| Kanban     | `column-grid-position-data-access.spec.ts` | Column positions the table refuses           |
| Board      | `board-dnd.spec.ts`                        | Board card D&D reorder                       |
| Board      | `board-settings.spec.ts`                   | Board settings dialog                        |
| Board      | `board-settings-card-display.spec.ts`      | Card display settings                        |
| Board      | `board-settings-subtitle.spec.ts`          | Subtitle edit & visibility                   |
| Board      | `board-settings-narrow-viewport.spec.ts`   | Board settings on a 375px phone              |
| Board      | `board-settings-two-tabs.spec.ts`          | Settings of one board saved in two tabs      |
| Board      | `board-settings-data-access.spec.ts`       | What `merge_board_settings` does by itself   |
| Board      | `dialogs-and-forms.spec.ts`                | Color, labels and sizes of dialogs and forms |
| Board      | `toast-over-dialog.spec.ts`                | Notifications above an open dialog           |
| Board      | `board-header-inline-edit.spec.ts`         | Inline editable board header                 |
| Board      | `boards-page-header-inline-edit.spec.ts`   | Boards page header edit                      |
| Board      | `create-board.spec.ts`                     | Board creation                               |
| Board      | `boards.spec.ts`                           | Board list                                   |
| Board      | `favorites.spec.ts`                        | Favorites feature                            |
| Board      | `board-bundle-db-contract.spec.ts`         | What the query of a board page returns       |
| Board      | `board-creation-data-access.spec.ts`       | What `create_board_with_status_lists` does   |
| Board      | `board-not-found.spec.ts`                  | Board not found                              |
| Account    | `account-deletion.spec.ts`                 | Account deletion flow                        |
| Account    | `account-profile.spec.ts`                  | Account page                                 |
| MCP        | `agent-connection.spec.ts`                 | Sign-in, Allow, Deny, Disconnect of an agent |
| MCP        | `agent-token-data-access.spec.ts`          | The token of an agent opens no table         |
| MCP        | `append-project-note.spec.ts`              | An agent adds to a note                      |
| Repo       | `add-repository-combobox.spec.ts`          | Add repository combobox                      |
| Repo       | `add-repository-pagination.spec.ts`        | Repository pagination                        |
| Repo       | `repo-card-display.spec.ts`                | Board name, columns, Add Repositories        |
| Repo       | `repo-card-description.spec.ts`            | Card description                             |
| Repo       | `remove-from-board.spec.ts`                | Remove card from board                       |
| Repo       | `one-repo-across-boards.spec.ts`           | One repo per user (#215)                     |
| Board      | `several-boards-data-access.spec.ts`       | A repository on several boards (database)    |
| Board      | `repository-on-several-boards.spec.ts`     | A repository on several boards               |
| Repo       | `repository-memory.spec.ts`                | Note, links, comment kept (#216)             |
| Repo       | `move-to-another-board.spec.ts`            | Move card between boards                     |
| Repo       | `memory-follows-card.spec.ts`              | Note, links, v1 plan after a rename          |
| Repo       | `project-info-data-access.spec.ts`         | Who reads and writes a note, and the checks  |
| Repo       | `open-on-github.spec.ts`                   | Open on GitHub in a new tab                  |
| Repo       | `card-title-link.spec.ts`                  | The title opens the website, Set Website     |
| Comment    | `comment-display.spec.ts`                  | Comment display                              |
| Comment    | `comment-inline-edit.spec.ts`              | Comment inline editing                       |
| Comment    | `comment-color-theme-independence.spec.ts` | Color theme independence                     |
| Comment    | `comment-actions-menu.spec.ts`             | Comment menu (pointer, keys)                 |
| Comment    | `comment-visibility.spec.ts`               | Hide and show the comment of a card          |
| Comment    | `back-after-a-change.spec.ts`              | Comments and v1 plans after Back             |
| Note       | `note-modal.spec.ts`                       | Note modal (rich text)                       |
| Note       | `note-changed-elsewhere.spec.ts`           | A note saved in another tab meanwhile        |
| Note       | `note-drafts-kept.spec.ts`                 | Drafts after a reload and in two tabs        |
| Links      | `project-info-links.spec.ts`               | Project info links                           |
| V1 plan    | `v1-plan.spec.ts`                          | Write, edit, approve, reopen, clear          |
| V1 plan    | `v1-plan-data-access.spec.ts`              | What the table refuses of a v1 plan          |
| Portfolio  | `repository-portfolio-data-access.spec.ts` | Who reads and writes a stage, and the checks |
| Portfolio  | `repository-inbox.spec.ts`                 | Repository Inbox: stages, search, details    |
| Portfolio  | `focus-board.spec.ts`                      | Focus Board: drags, the limit, Compare       |
| Portfolio  | `mark-v1-done-on-ship.spec.ts`             | Focus Board: Mark v1 Done after a move       |
| Portfolio  | `project-cockpit.spec.ts`                  | Project Cockpit: cards, note, services       |
| Portfolio  | `ci-and-human-commits.spec.ts`             | CI and last human commit on three pages      |
| Portfolio  | `vigil.spec.ts`                            | Vigil: lanes, a new stage, keys, no answer   |
| MCP        | `mcp-api.spec.ts`                          | Agent tools through the real route           |
| Settings   | `settings.spec.ts`                         | Settings page                                |
| Settings   | `page-switches.spec.ts`                    | Pages turned off                             |
| Onboarding | `onboarding.spec.ts`                       | The five onboardings and their beacon        |
| Settings   | `persisted-save.spec.ts`                   | What writes the stored settings              |
| Page       | `page-header.spec.ts`                      | One header for every page, skeletons         |
| Theme      | `sidebar-theme-toggle.spec.ts`             | Theme toggle                                 |
| Theme      | `theme-persistence.spec.ts`                | Theme persistence                            |
| Theme      | `theme-visual-application.spec.ts`         | Theme visual application                     |
| Search     | `command-palette.spec.ts`                  | Command palette, the row Search              |
| Sidebar    | `page-switches-data-access.spec.ts`        | Which pages are on, in the database          |
| Sidebar    | `sidebar-collapse.spec.ts`                 | Sidebar collapse                             |
| Sidebar    | `sidebar-narrow-viewport.spec.ts`          | Sidebar below 768px                          |
| Sidebar    | `sidebar-rows.spec.ts`                     | Rows, marked row, logo, colors of the theme  |
| Sidebar    | `sidebar-page-order.spec.ts`               | Page links dragged into another order        |
| Layout     | `names-that-cannot-break.spec.ts`          | Long names and ordinary words                |
| SSR        | `ssr-hydration-board.spec.ts`              | SSR hydration (board)                        |
| SSR        | `board-page-hydration.spec.ts`             | Old stored board, time zones                 |
| SSR        | `refetch-keeps-client-state.spec.ts`       | `router.refresh()` keeps dialogs and text    |
| Page       | `page-titles.spec.ts`                      | Page titles                                  |
| Unauth     | `landing.spec.ts`                          | Landing page                                 |
| Unauth     | `login.spec.ts`                            | Login page                                   |
| Unauth     | `mcp-guide.spec.ts`                        | MCP Server guide and the way to it           |
| Unauth     | `page-titles.spec.ts`                      | Unauthenticated page titles                  |
| Unauth     | `board-data-access.spec.ts`                | Board database access                        |
| Unauth     | `ssr-hydration.spec.ts`                    | SSR hydration (unauth)                       |
| Security   | `xss-smoke.spec.ts`                        | XSS injection prevention                     |
| Security   | `repository-names-stay-private.spec.ts`    | No repository name in Referer and page views |
| Auth       | `silent-token-refresh.spec.ts`             | `/api/auth/github/refresh`                   |
| Coverage   | `shipped-todo-coverage.spec.ts`            | Playwright for shipped TODO fixes            |

---

## 13) Release & CI/CD

### 13.1 CalVer Release Workflow

- **Format**: `YYYY.M.DD` (no zero-padding, no `v` prefix)
- **Same-day suffix**: `2026.2.16`, `2026.2.16.1`, `2026.2.16.2`
- **Trigger**: Every push to `main` (= every PR merge)
- **Release notes**: Auto-generated from PR titles (`gh release create --generate-notes`)
- **The tag is not the app version**: CalVer is tag-only (web app, not distributed). The app version lives in `VERSION` and `CHANGELOG.md` (four parts, e.g. `0.4.2.0`) and in `package.json` (its first three parts)
- **Workflow**: `.github/workflows/release.yml` (pure `gh` CLI, zero dependencies)

### 13.2 Checks

`build.yml`, `e2e.yml`, `fallow.yml`, `lint.yml`, `test.yml` and `typecheck.yml` run on every pull request to `main` and every push to `main`.

### 13.3 Build-Time Safety Guards

- `next.config.ts` throws `FATAL` error if test env vars are present in Vercel builds
  - `APP_ENV=test` → blocks (would bypass all authentication)
  - `NEXT_PUBLIC_ENABLE_MSW_MOCK=true` → blocks (would enable mock data)
- Only guard `VERCEL` env (E2E CI intentionally uses `APP_ENV=test` + `next build`)

---

## References

- [Harmonizer - Evil Martians](https://harmonizer.evilmartians.com/)
- [W3C WCAG 2.1](https://www.w3.org/TR/WCAG21/)
- [WebAIM Contrast Checker](https://webaim.org/resources/contrastchecker/)
- [Material Design 3 - Menus](https://m3.material.io/components/menus/guidelines)
- [GitHub Docs - Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects/)
- [Supabase Docs](https://supabase.com/docs/)
- [Deque University - Color Contrast](https://dequeuniversity.com/rules/axe/4.8/color-contrast)
- [nextjs-toploader](https://github.com/TheSGJ/nextjs-toploader)
- [Plate.js](https://platejs.org/)
