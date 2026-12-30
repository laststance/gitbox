---
name: GitBox
description: Kanban boards and work lists for GitHub repositories
colors:
  background: 'oklch(1 0 0)'
  foreground: 'oklch(0.145 0 0)'
  card: 'oklch(1 0 0)'
  card-foreground: 'oklch(0.145 0 0)'
  popover: 'oklch(1 0 0)'
  popover-foreground: 'oklch(0.145 0 0)'
  primary: 'oklch(0.205 0 0)'
  primary-foreground: 'oklch(0.985 0 0)'
  secondary: 'oklch(0.97 0 0)'
  secondary-foreground: 'oklch(0.205 0 0)'
  muted: 'oklch(0.97 0 0)'
  muted-foreground: 'oklch(0.54 0 0)'
  accent: 'oklch(0.97 0 0)'
  accent-foreground: 'oklch(0.205 0 0)'
  destructive: 'oklch(0.5 0.2 27)'
  destructive-foreground: 'oklch(0.985 0 0)'
  border: 'oklch(0.922 0 0)'
  input: 'oklch(0.922 0 0)'
  ring: 'oklch(0.63 0 0)'
  highlight: 'oklch(0.852 0.199 91.936)'
  brand: 'oklch(0.623 0.214 259.815)'
  success: 'oklch(0.48 0.13 145)'
  success-foreground: 'oklch(0.98 0 0)'
  warning: 'oklch(0.47 0.157 37.304)'
  warning-foreground: 'oklch(0.985 0 0)'
  favorite: 'oklch(0.555 0.163 48.998)'
  favorite-foreground: 'oklch(0.985 0 0)'
  link: 'oklch(0.205 0 0)'
  beacon: 'oklch(0.546 0.215 262.881)'
  dark-background: 'oklch(0.145 0 0)'
  dark-foreground: 'oklch(0.985 0 0)'
  dark-card: 'oklch(0.235 0 0)'
  dark-card-foreground: 'oklch(0.985 0 0)'
  dark-popover: 'oklch(0.235 0 0)'
  dark-popover-foreground: 'oklch(0.985 0 0)'
  dark-primary: 'oklch(0.922 0 0)'
  dark-primary-foreground: 'oklch(0.205 0 0)'
  dark-secondary: 'oklch(0.3 0 0)'
  dark-secondary-foreground: 'oklch(0.985 0 0)'
  dark-muted: 'oklch(0.3 0 0)'
  dark-muted-foreground: 'oklch(0.708 0 0)'
  dark-accent: 'oklch(0.3 0 0)'
  dark-accent-foreground: 'oklch(0.985 0 0)'
  dark-destructive: 'oklch(0.704 0.191 22.216)'
  dark-destructive-foreground: 'oklch(0 0 0)'
  dark-border: 'oklch(1 0 0 / 10%)'
  dark-input: 'oklch(1 0 0 / 15%)'
  dark-ring: 'oklch(0.556 0 0)'
  dark-highlight: 'oklch(0.852 0.199 91.936)'
  dark-brand: 'oklch(0.707 0.165 254.624)'
  dark-success: 'oklch(0.7 0.12 145)'
  dark-success-foreground: 'oklch(0.15 0 0)'
  dark-warning: 'oklch(0.837 0.128 66.29)'
  dark-warning-foreground: 'oklch(0 0 0)'
  dark-favorite: 'oklch(0.828 0.189 84.429)'
  dark-favorite-foreground: 'oklch(0 0 0)'
  dark-link: 'oklch(0.922 0 0)'
  dark-beacon: 'oklch(0.707 0.165 254.624)'
  dark-column: 'oklch(0.185 0 0)'
typography:
  page-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: '1.5rem'
    fontWeight: 700
    lineHeight: 1.333
  name:
    fontSize: '1.25rem'
    fontWeight: 600
    lineHeight: 1.4
  section-title:
    fontSize: '1.125rem'
    fontWeight: 600
    lineHeight: 1.333
  lead:
    fontSize: '1rem'
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontSize: '0.875rem'
    fontWeight: 400
    lineHeight: 1.429
  label:
    fontSize: '0.875rem'
    fontWeight: 500
    lineHeight: 1.429
  caption:
    fontSize: '0.75rem'
    fontWeight: 400
    lineHeight: 1.333
rounded:
  sm: '6px'
  md: '8px'
  lg: '10px'
  xl: '14px'
spacing:
  icon-gap: '8px'
  card-padding: '16px'
  column-gap: '16px'
  page-inline: '24px'
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.primary-foreground}'
    typography: '{typography.label}'
    rounded: '{rounded.md}'
    height: '36px'
    padding: '8px 16px'
  button-destructive:
    backgroundColor: '{colors.destructive}'
    textColor: '{colors.destructive-foreground}'
    typography: '{typography.label}'
    rounded: '{rounded.md}'
    height: '36px'
    padding: '8px 16px'
  button-outline:
    backgroundColor: '{colors.background}'
    textColor: '{colors.foreground}'
    typography: '{typography.label}'
    rounded: '{rounded.md}'
    height: '36px'
    padding: '8px 16px'
  input:
    textColor: '{colors.foreground}'
    rounded: '{rounded.md}'
    height: '36px'
    padding: '4px 12px'
  card:
    backgroundColor: '{colors.card}'
    textColor: '{colors.card-foreground}'
    rounded: '{rounded.lg}'
    padding: '16px'
  dialog:
    backgroundColor: '{colors.popover}'
    textColor: '{colors.popover-foreground}'
    rounded: '{rounded.lg}'
    padding: '24px'
  menu-item:
    textColor: '{colors.popover-foreground}'
    rounded: '{rounded.sm}'
    padding: '6px 8px'
  menu-item-focus:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.accent-foreground}'
---

# Design System: GitBox

How GitBox looks, and why. Read it before any change of the UI. The values above are those of System light and, with `dark-` in front, of System dark; `src/tests/unit/styles/design-md-tokens.test.ts` holds them equal to `src/styles/globals.css`.

## Overview

GitBox is a work screen: calm, dense and quick to scan. The user's theme sets the color. The page, a column and a card are told apart by their fill. One filled button marks the main action of a header or a dialog. The landing page is the one exception: it has a display font of its own.

**Key Characteristics:**

- 16 color schemes: System light and dark, and 14 themes
- Small text (14px, 12px) at 4.5:1 or more in every one of them
- No border where a fill says it
- The same place for a title on every page

## Colors

Every color of the app is a token, a CSS variable in OKLCH. A class such as `text-gray-600` ignores the theme and is not used. What is data or a brand has its own colors: the colors of comments and columns, the swatches of the theme menu, code, the GitHub button, the picture of a board on the landing page.

### The themes

- **System**, the default: `:root` and `.dark` of `src/styles/globals.css`, gray, by the setting of the OS
- **Light**: Default, Sunrise, Sandstone, Mint, Sky, Lavender, Rose
- **Dark**: Dark, Midnight, Graphite, Forest, Ocean, Plum, Rust

The values of the 14 are in [`src/styles/themes.css`](src/styles/themes.css). A light theme has its page at a lightness of about 0.94, a card at 0.97 and a muted fill at 0.91. A dark theme has its page at about 0.12, a column at 0.17, a card at 0.20 and a muted fill at 0.24.

### Surfaces

- **`--background`**: the page
- **`--column`**: a column of a board, and the sidebar. A light theme takes `--muted`, a dark one sets a value between its page and its cards
- **`--card`** and **`--popover`**: a card, a menu, a dialog. The two are equal, so that a menu is not darker than the card it covers
- **`--muted`**: a fill for what is secondary
- **`--accent`**: the row under the pointer, a selected row, a menu item under the pointer or the keyboard

### Text

Text is 4.5:1 or more on what it stands on, an icon or a line that carries meaning 3:1, in every theme. Do not give a text color a part of its opacity: `text-muted-foreground/70` was 2.8:1.

- **`--foreground`**: what is read first
- **`--muted-foreground`**: what is read second. 4.5:1 on the page, a card, muted and, in System light, on the accent
- **`--link`** (`LINK_TEXT_CLASS`): text in the color of the theme, on the page, a card, muted, or the theme color at 10% and 20%. `text-primary` is for a fill, not for text: it is below 4.5:1 on the theme tint in 12 of the 14 themes
- **`--accent-foreground`**: on the accent fill, set on the row so that its lines inherit it. `text-muted-foreground` is between 1.9:1 and 2.5:1 there in six dark themes. A check mark in a menu item has no color of its own
- A label on the theme tint (`bg-primary/10`) keeps the text color of its surface: `text-foreground` for the badge of a selected repository and the chosen font size
- Save on a comment tint is `text-foreground`

### Colors with a meaning

- **`--destructive`**: deletes something. The label on it is `text-destructive-foreground`, never `text-white`: it is near-white in the light themes and black in the dark ones, whose reds are too light for white. The same red is also text, on each surface and on its own 5% and 10% tint
- **`--warning`**: a write that may have happened, a counter near its limit (`NEAR_LIMIT_COUNTER_TEXT_CLASS`), more than five repositories in Now, a repository that needs a look. Not red: nothing was refused
- **`--success`**: a save that went through
- **`--favorite`**: the star of a board
- **`--beacon`**: the dot that plays an onboarding, the same blue in every theme

### Focus

A focus ring is 2px, `ring-ring`, at full opacity, on every control. An element without a ring of its own gets the outline of the browser in the same color (`outline-ring` on `*`). `--ring` is 3:1 on a card, a column, a menu and the page.

The gap between a control and its ring (`ring-offset-*`) has the color of the page, because `globals.css` sets `--tw-ring-offset-color`; Tailwind draws it white. A control on another surface names that color (`ring-offset-card`) or leaves the gap out, as `RepoCard` does.

### What holds the numbers

Each test computes the contrast in every theme. Change a color, or the opacity of a hover or a tint, only together with its test in `src/tests/unit/styles/`.

| Test                                                                                                       | Holds                                                                                            |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `surface-steps`                                                                                            | The page, a column and a card differ                                                             |
| `destructive-color-contrast`                                                                               | The red as a fill, at rest and under the pointer, and as text                                    |
| `accent-fill-contrast`                                                                                     | What stands on the accent fill                                                                   |
| `link-color-contrast`                                                                                      | Text in the theme color, and muted text                                                          |
| `warning-color-contrast`, `comment-counter-contrast`, `board-card-star-contrast`, `success-color-contrast` | The colors with a meaning                                                                        |
| `focus-ring-contrast`                                                                                      | The color of the ring                                                                            |
| `hairline-contrast`                                                                                        | A line that is the text color at a part of its opacity: a swatch, a board card under the pointer |
| `v1-block-contrast`, `vigil-contrast`, `sidebar-label-contrast`, `onboarding-contrast`                     | The parts they name                                                                              |
| `design-rules`                                                                                             | No color outside the tokens, no muted text at a part of its opacity, one focus ring              |
| `design-md-tokens`                                                                                         | This file and `globals.css` have the same values                                                 |

## Typography

**Font of the app:** the font of the system (`-apple-system`, `SF Pro Text`, `Segoe UI`, Roboto, `Helvetica Neue`, Arial). **Font of the landing page:** Mona Sans, weight 600, for its `h1` and `h2` only (`src/app/(landing)/fonts.ts`). It is a file of the repository, not loaded from Google.

### Hierarchy

- **Title of a page or a board** (700, 24px; 20px below 640px): one on each page, at the same place on all of them
- **Heading of a part of a page** (600, 18px, line height 24px, `PAGE_SECTION_TITLE_CLASS`): without an icon, but for the lanes of Vigil
- **Name of a board in a list, a heading of the privacy policy and the terms, a page that could not be shown** (600, 20px)
- **Title of a dialog** (600, 18px)
- **Title of a step of an onboarding** (600, 16px). The address of a link in the note dialog and a comment in the size Default are 16px too
- **Heading inside a dialog** (600, 14px): smaller than the title of the dialog
- **Name on a card** (600, 14px), under the name of its owner in 12px
- **Body** (400, 14px): text, fields, menus. A field is 16px on a phone, or iOS zooms into it
- **Label** (500, 14px): buttons, rows of the sidebar, names of fields
- **Small text** (400 or 500, 12px): counts, dates, badges, the buttons at the foot of a card. Nothing is smaller

The numbers of a count or a column of numbers have one width (`tabular-nums`). Code is `font-mono`.

## Layout

A page beside the sidebar is `PAGE_FRAME_CLASS`: at most 1536px wide, 24px from the sidebar and 16px on a phone, and not centered, so that a title stays where it is from page to page. Narrow content is `max-w-2xl` below the header. Long text (the privacy policy, the terms, the MCP guide) has 75 characters in a line at most. [`CLAUDE.md`](CLAUDE.md) has the rest under "Page header", "Sidebar rows and colors" and "Sidebar below 768px".

- **Breakpoints**: 640px (a header becomes a row), 768px (the sidebar stands beside the page)
- **Between an icon and its word**: 8px. `Button` and `DropdownMenuItem` have it as their gap, so an icon in them has no margin of its own. The three buttons at the foot of a card have 6px (`CARD_ACTION_CLASS`), or they do not fit on one line of a 280px column
- **Between columns**: 16px. A column is 280px wide or more
- **Inside a card**: 16px. Inside a dialog: 24px
- **An icon trigger** is 36px with an icon of 16px in its middle (`ICON_TRIGGER_CLASS`). One that is no `Button` needs `inline-flex items-center justify-center`, or its icon falls to the left edge
- **For a finger** (`pointer-coarse:`) a control is 44px: a row of the sidebar, an item of a menu, a button of a header. An icon trigger stays 36px and grows its target

### Compact Mode

`data-density="compact"` on `<html>`: the script in the root layout sets it before the first paint, `useCompactMode` keeps it, and the variant `compact:` of `globals.css` reads it. A new card or lane gets its `compact:` padding; no component asks the store. `e2e/logged-in/board-surfaces.spec.ts` measures it.

### Names that cannot break

A board name, a column name and the title of the boards page may have 50 characters, a subtitle 100 and a repository name 100, and none of them needs a space. Left to itself a flex item does not get narrower than its longest word, so a name of one word pushes the control beside it out of reach. Two classes break such a word:

- **`wrap-anywhere`** breaks the word where the line ends and lets the box get narrower than the word. For the title of a card, the title of a column, the text of a v1 plan, and everything in a dialog (`DialogContent` and `AlertDialogContent` carry it). A list that Radix draws in a portal does not inherit it: `SelectContent` carries it itself and ends where the screen does. A mark of a fixed size beside the name (a color dot) needs `shrink-0`
- **`wrap-break-word`** keeps an ordinary word whole and breaks only what is wider than the box. For a row that gets tight, where `wrap-anywhere` broke a board name of eleven letters:
  - the name of a board card may run on under the buttons of the card, as far as its padding: `max-w-[calc(100%+4rem)]` on its box, `min-w-0` on the name
  - the title of a board shares the row with the buttons while it has 16rem there (`flex-1 basis-64 min-w-0`); else the buttons go below it as a group (`shrink-0`)
  - the header of the boards page is a column below 640px; from there its text gives way (`min-w-0`)

The select of a dialog shows one line of the chosen name (`line-clamp-1`). `e2e/logged-in/names-that-cannot-break.spec.ts` measures each place. A new place that shows a name beside a control gets one of the two classes and a test there, for one long word and for an ordinary one.

## Elevation & Depth

Depth is a step of fill, not a shadow. A board is three surfaces: the page, a column and a card. A column has no border, so its fill differs from both (`surface-steps.test.ts`).

- **A menu, a list of options** and **a dialog** have the fill of a card (`bg-popover`). `DialogContent` sets `--background` to the same color, so a field and the gap of a focus ring inside match it. No dialog has a fill of its own
- **Behind a dialog**, the command palette and the sidebar that lies over the page: black at 80%, without a blur
- **Inside a column** a hover is `bg-foreground/10` and a drop `bg-foreground/5`, not the accent: in System light the accent is the fill of the column

### Shadow Vocabulary

- **`shadow-sm`**: a card at rest, a field, a button with an outline
- **`shadow-md`**: a card under the pointer, a menu, a list of options
- **`shadow-lg`**: a dialog; a card under the pointer in a dark theme, where a smaller one is not seen
- **`shadow-2xl`**: what is dragged

## Shapes

- **6px** (`rounded-sm`): an item of a menu, a small button at the foot of a card
- **8px** (`rounded-md`): a button, a field, a row of the sidebar, a menu
- **10px** (`rounded-lg`, `--radius`): a card, a dialog
- **14px** (`rounded-xl`): a column
- **4px** (`rounded`): a badge, a skeleton line
- **Round** (`rounded-full`): a picture of a person, a color dot, a switch, a count

A border is 1px of `--border`. An unticked box is its border alone, in `--primary`, 3:1 on the card.

## Motion & Micro-interaction

Motion says where something went. Nothing moves for its own sake.

- **200ms**: a menu or a dialog opens and closes, a column or a card gets its shadow, the drop fill. **150ms** (the default of Tailwind): the color of a control under the pointer
- **300ms**: the width of the sidebar and the parts of the landing page. Nothing takes longer
- **`prefers-reduced-motion`**: `globals.css` ends every animation and transition at once. What a script animates asks for it itself (the popover of an onboarding, a drop of dnd-kit)
- A change that is saved shows at once and goes back when it is refused. A control is not locked meanwhile

## Voice & Content Strategy

Plain words, short sentences, the names the app uses.

- **A command that names a thing of the app** is in Title Case: Create Board, Add Column, New Board…, Move to Another Board. So is a command of the app itself: Sign Out
- **A phrase that recovers or leads somewhere** is in sentence case: Try again, Reload page, Reload boards, Open your boards, Choose an existing board
- **A message says what happened and what to do next.** A write that may have happened is told as that ("Could not confirm that the change was saved"), not as a failure
- **An empty place** says what belongs there and offers the way to it

## Components

### Button

`src/components/ui/button.tsx`. 36px high, 14px at 500, 8px corners. 32px and 12px in a row of controls.

- **`default`**: the theme color. One for each header, one for each dialog, and in Board Settings one for each tab. It is the main action
- **`outline`** and **`secondary`**: every other action
- **`ghost`**: an icon, an action inside a row
- **`destructive`**: the last step of a deletion
- Under the pointer the fill is at 90% (`secondary` 80%), `outline` and `ghost` take the accent. Disabled: 50%, no pointer. What is needed now and then goes into a "…" menu, not into a button

### Input and Select

36px high (a select of a dialog 40px), a border in `--input`, 8px corners. The placeholder is `--muted-foreground`. An error is `text-destructive` under the field, and the field names it with `aria-describedby`.

### Switch

36px by 20px. For a setting that takes effect at once: there is no button to save it, and the switch goes back when the save is refused.

### Card

`bg-card`, a border, 10px corners, 16px inside. A repository card (`RepoCard`) can be focused, and the ring is around the card. Its title is a link and a place to drag it by. The buttons at its foot are 12px in `--muted-foreground`.

### Column

`StatusColumn` in the fill `--column`, 14px corners, no border (one with `prefers-contrast: more`). Its name is 14px at 500 in `--muted-foreground` and stays at the top while its cards scroll.

### Dialog

`DialogContent`: at most 512px wide unless it says so, 24px inside, 10px corners from 640px on. Its buttons are a row at the right, and below 640px a stack with the main action on top (`DialogFooter`). The chosen tab of a dialog is `bg-accent`, not a filled button. The focus goes back to what opened it.

### DropdownMenu

8px corners, a shadow. An item is an icon of 16px, 8px, a word. What deletes stands last, in `--destructive`.

### PageHeader

Title, one line, one action. A `loading.tsx` draws the same header, so nothing moves when the page is there.

### Sidebar row

`sidebarRowClass`: 36px high, the icon 24px and the text 52px from the left edge, open or collapsed. The row of the page the user is on is the text color at 10%, the one under the pointer at 5%.

## Do's and Don'ts

### Do:

- **Do** take every color from a token of the theme.
- **Do** give one filled button to a header or a dialog, for its main action.
- **Do** draw a focus ring of 2px in `ring-ring`.
- **Do** leave 8px between an icon and its word.
- **Do** give a button without a word a name (`aria-label`).
- **Do** underline a link that stands inside a sentence.
- **Do** give a control 44px where a finger is the pointer.
- **Do** try one word of 100 letters wherever a name stands beside a control.

### Don't:

- **Don't** give muted text or a focus ring a part of its opacity.
- **Don't** use `text-primary` or `text-white` for text: `text-link` and the foreground of the fill are for that.
- **Don't** give a column a border or a dialog a fill of its own.
- **Don't** let a page move when its data arrives.
