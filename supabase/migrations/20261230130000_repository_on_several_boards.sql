-- ============================================================================
-- Migration: a repository can be on several boards, when its user says so
-- ============================================================================
-- Issue #461. Until now a unique index kept a repository on one board of a user
-- (#215), because two cards had notes that went out of step. Since #216 the note
-- belongs to the repository, so the rule becomes a choice.
--
-- `allow_repository_on_several_boards` is off for everyone. While it is off, the
-- trigger refuses a second card as the index did, with the same code (23505).
--
-- - One card per board stays a unique index, whatever the setting says.
-- - Two tabs that add the same repository take turns (a lock for each user), so
--   the second one sees the card of the first.
-- - The setting is asked for on INSERT only. A card that is there already can be
--   renamed and can get its id: no code puts another repository into a card.
-- - A card that moves to another board is not asked either: that makes no second
--   card. The index of the board refuses one the board has already.
--
-- Runs again without harm. To take it back, a migration has to bring the two
-- indexes for a user back, and to refuse while a repository has two cards.
-- ============================================================================

DO $migration$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  LOCK TABLE public.repocard IN ACCESS EXCLUSIVE MODE;

  ALTER TABLE public.user_settings
    ADD COLUMN IF NOT EXISTS allow_repository_on_several_boards boolean NOT NULL DEFAULT false;

  -- One card per board, whatever the setting says
  CREATE UNIQUE INDEX IF NOT EXISTS repocard_unique_repo_name_per_board
    ON public.repocard (board_id, lower(repo_owner), lower(repo_name));
  CREATE UNIQUE INDEX IF NOT EXISTS repocard_unique_github_repo_per_board
    ON public.repocard (board_id, github_repo_id) WHERE github_repo_id IS NOT NULL;

  -- The same keys as the two unique indexes below, for the lookups of the trigger
  CREATE INDEX IF NOT EXISTS repocard_repo_name_of_user
    ON public.repocard (user_id, lower(repo_owner), lower(repo_name));
  CREATE INDEX IF NOT EXISTS repocard_github_repo_of_user
    ON public.repocard (user_id, github_repo_id) WHERE github_repo_id IS NOT NULL;

  CREATE OR REPLACE FUNCTION public.check_other_cards_of_repository()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path = pg_catalog, public
  AS $function$
  DECLARE
    -- Not NEW.user_id: the order of the triggers must not matter
    v_owner uuid := (SELECT user_id FROM public.board WHERE id = NEW.board_id);
  BEGIN
    -- One at a time for each user, or two tabs do not see each other's card
    PERFORM pg_advisory_xact_lock(hashtextextended('repocard of ' || v_owner::text, 0));

    -- Always: a name belongs to one repository
    IF EXISTS (
      SELECT 1 FROM public.repocard other
      WHERE other.user_id = v_owner
        AND other.id <> NEW.id
        AND lower(other.repo_owner) = lower(NEW.repo_owner)
        AND lower(other.repo_name) = lower(NEW.repo_name)
        AND other.github_repo_id <> NEW.github_repo_id
    ) THEN
      RAISE EXCEPTION 'the card of another repository has this name'
        USING ERRCODE = 'unique_violation';
    END IF;

    -- An id that arrives must not hide what is saved under the name: the card
    -- would show the memory that has the id from then on
    IF TG_OP = 'UPDATE' AND OLD.github_repo_id IS NULL AND NEW.github_repo_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.projectinfo named
        WHERE named.user_id = v_owner AND named.github_repo_id IS NULL
          AND named.repo_key = lower(OLD.repo_owner) || '/' || lower(OLD.repo_name)
      )
      AND EXISTS (
        SELECT 1 FROM public.projectinfo with_id
        WHERE with_id.user_id = v_owner AND with_id.github_repo_id = NEW.github_repo_id
      )
    THEN
      RAISE EXCEPTION 'the repository has another memory under this id'
        USING ERRCODE = 'unique_violation';
    END IF;

    -- A second card only with the setting. A card that is there already may change
    IF TG_OP = 'INSERT'
      AND NOT coalesce((
        SELECT allow_repository_on_several_boards
        FROM public.user_settings WHERE user_id = v_owner
      ), false)
      AND EXISTS (
        SELECT 1 FROM public.repocard other
        WHERE other.user_id = v_owner
          -- An upsert of a card that is there comes by here too
          AND other.id <> NEW.id
          AND (
            other.github_repo_id = NEW.github_repo_id
            OR (
              lower(other.repo_owner) = lower(NEW.repo_owner)
              AND lower(other.repo_name) = lower(NEW.repo_name)
            )
          )
      )
    THEN
      RAISE EXCEPTION 'the repository has a card, and allow_repository_on_several_boards is off'
        USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
  END;
  $function$;

  CREATE OR REPLACE TRIGGER check_other_cards_of_repository
    BEFORE INSERT OR UPDATE OF github_repo_id, repo_owner, repo_name
    ON public.repocard
    FOR EACH ROW EXECUTE FUNCTION public.check_other_cards_of_repository();

  DROP INDEX IF EXISTS public.repocard_unique_repo_per_user;
  DROP INDEX IF EXISTS public.repocard_unique_github_repo_per_user;
END
$migration$;
