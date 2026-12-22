-- ============================================================================
-- Whether a card shows the comment of its repository: projectinfo.show_comment
-- ============================================================================
--
-- The board setting Inline Comment shows or hides the comment on every card of
-- a board. The owner can now choose it for one repository, with Hide Comment
-- or Show Comment in the card's menu. The choice lives beside comment and
-- comment_color, so it belongs to the repository and comes back with its card.
--
--   NULL   as the board's setting Inline Comment
--   true   shown, also on a board that hides comments
--   false  hidden, also on a board that shows comments
--
-- Nullable and without a default: every stored row reads NULL, which is what
-- its card shows today, and no row is rewritten. The build before this one
-- does not select the column, so the migration can run before the deploy.
--
-- One transaction (a DO block). Safe to run again.
--
-- Rollback (new migration), once no running build selects the column:
--   ALTER TABLE public.projectinfo DROP COLUMN show_comment;
-- ============================================================================

DO $migration$
BEGIN
  -- Adding a column locks the table: give up rather than hold up every read
  PERFORM set_config('lock_timeout', '5s', true);

  ALTER TABLE public.projectinfo
    ADD COLUMN IF NOT EXISTS show_comment boolean;

  COMMENT ON COLUMN public.projectinfo.show_comment IS
    'Whether a card shows the comment of this repository. NULL: as the board setting Inline Comment.';
END
$migration$;
