# Reorder the page links of the sidebar (#456)

Issue #456 holds the full request: behavior, keys, first paint, acceptance criteria. This plan says how it is built and settles what the issue leaves open. Where the two differ, this plan is right.

## Result

The page links of the sidebar are dragged into the order the user wants, with a mouse, a finger or the keyboard. The order is kept in this browser and is there from the first paint. #455 landed first, so there are six links: Repository Inbox, Focus Board, Project Cockpit, Vigil, Boards, Favorites.

## What the issue leaves open

| Case                                                                                                         | Decision                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| A link is dragged by the browser itself once the mouse moves, and dnd-kit then gets no more moves            | `draggable={false}` on the row. It cannot be dropped on the bar of tabs any more                                                   |
| The pointer is over the dragged row, and the hover color of a row is a tint, so the rows below shine through | The dragged row names its hover color too                                                                                          |
| Enter on a link that `KeyboardSensor` listens to                                                             | It is a key to drop with, and no key to lift with: at rest it opens the page                                                       |
| `OwnElementKeyboardSensor` refuses every key on a link                                                       | dnd-kit's own `KeyboardSensor`: the row holds no control of its own                                                                |
| The page ids are read by the sidebar, the script before the first paint and, with #457, by the server        | `src/lib/constants/sidebar-pages.ts` with id, label and route, and not in the folder of the sidebar. The icons stay in the sidebar |
| The rule for the order stands twice, because the script runs before any module                               | One unit test runs the script and the function on the same stored values                                                           |
| An id of a later version in the stored order                                                                 | Left out, and gone with the next drag                                                                                              |
| A finger that rests 200ms and lifts without a move                                                           | It was a lift: the page does not open, as with the title of a card                                                                 |
| The window loses the focus while a row is dragged                                                            | The row goes back, as with every keyboard drag of Focus Board                                                                      |

## Steps

1. `src/lib/constants/sidebar-pages.ts` (ids, label, route), `src/components/Sidebar/order-sidebar-pages.ts`, `settingsSlice.ts` (`sidebarPageOrder`, optional).
2. `src/app/theme-init-script.ts` out of `layout.tsx`, with `--sidebar-order-<id>`.
3. `data-lifts-card` becomes `data-drag-link`, `LIFTS_CARD_SELECTOR` becomes `DRAG_LINK_SELECTOR`; `ignoreClickAfterLift` also stops the click; `cancelKeyboardDrag` moves to `src/lib/utils/`.
4. `NavItem.tsx` (out of `Sidebar.tsx`, with an optional `drag`), `SidebarPages.tsx`, `Sidebar.tsx` (renders it, and leaves Escape to a drag).
5. Tests, then SPEC.md, CLAUDE.md.

## Tests

| Case                                                                                                                                               | Where                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Default, stored, missing page, unknown and repeated ids, no array                                                                                  | `order-sidebar-pages.test.ts`     |
| Script and function agree for every one of those values                                                                                            | `theme-init-script.test.ts`       |
| A click after a drag reaches nobody                                                                                                                | `ignore-click-after-lift.test.ts` |
| A stored order is rendered; a new page shows behind its predecessor                                                                                | `Sidebar.test.tsx`                |
| Mouse and reload, first paint without scripts, hydration, click against drag, no progress bar, keyboard and focus, rail, finger, Escape on a phone | `sidebar-page-order.spec.ts`      |

## Not included

What the issue lists under "Out of Scope".

## Undo

Revert the pull request. A stored order stays in localStorage and nothing reads it.
