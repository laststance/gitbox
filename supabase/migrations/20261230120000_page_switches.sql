-- ============================================================================
-- Migration: a switch for each page of the sidebar
-- ============================================================================
-- Issue #457. A user turns a page off that they do not use: its links leave the
-- app and its address says so. Nothing they saved is deleted.
--
-- One column for each page, not a list in one column: a save writes only the
-- column it names, so two tabs that turn off two pages do not undo each other.
--
-- Every page is on for everyone. The default is a constant, so the table is not
-- written anew. The policies and the rights of the table cover new columns.
-- A user without a row has every page on.
--
-- Read and written in src/lib/page-switches and setPageSwitch
-- (src/lib/actions/user-settings.ts). A new page of the sidebar needs a column
-- of its own here, named show_<id of SIDEBAR_PAGE_IDS>.
-- ============================================================================

ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS show_inbox     boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_focus     boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_cockpit   boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_vigil     boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_boards    boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_favorites boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.user_settings.show_inbox IS 'Whether Repository Inbox is on: its links and the page';
COMMENT ON COLUMN public.user_settings.show_focus IS 'Whether Focus Board is on: its links and the page';
COMMENT ON COLUMN public.user_settings.show_cockpit IS 'Whether Project Cockpit is on: its links and the page';
COMMENT ON COLUMN public.user_settings.show_vigil IS 'Whether Vigil is on: its links and the page';
COMMENT ON COLUMN public.user_settings.show_boards IS 'Whether the sidebar has the link Boards. The page always works';
COMMENT ON COLUMN public.user_settings.show_favorites IS 'Whether Favorites is on: its link, the page and the star on a board card';
