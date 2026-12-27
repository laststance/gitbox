-- ============================================================================
-- The memory of a repository follows its card (issues #347 and #368)
-- ============================================================================
--
-- A projectinfo row belongs to a repository: by github_repo_id once GitHub has
-- confirmed it, by its name until then. Its id and its name were written apart
-- from those of the card, and went out of step:
--
--   - A card had its id, its memory had none (5 rows on production,
--     2026-12-27). When the repository is renamed and another one takes the
--     name, the note, the links and an approved v1 plan show on that other one.
--   - A card had the new name of its repository, its memory the old one (1 row).
--     Row level security refuses every write to such a row that does not
--     rename it, so the owner could not approve the v1 plan.
--   - A card could not take the new name of its repository in the app: the
--     memory had to be renamed first, and row level security refuses that too.
--
-- 1. The trigger. When a card with an id is added, or gets its id, or changes
--    its name, the memory of its repository takes the id and the name of the
--    card in the same transaction. When another row holds the name, an update
--    of the card is refused with 23505, or the card would show what belongs to
--    another repository. An insert is not refused: the note of a repository
--    that has no card any more must not keep a new one off the board, and
--    writeRepositoryMemory frees the name when it can.
-- 2. The data. The six rows above. updated_at stays: the browser drops the
--    draft of a note that was saved after it.
--
-- Refuses before the first write when a card has two memories, one with its id
-- and one with its name and no id. One statement, and re-runnable: a second run
-- finds no row to change.
--
-- Rollback (new migration):
--   DROP TRIGGER keep_memory_with_card ON public.repocard;
--   DROP FUNCTION public.keep_memory_with_card();
-- ============================================================================

DO $migration$
DECLARE
  v_doubled integer;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  LOCK TABLE public.repocard, public.projectinfo IN SHARE ROW EXCLUSIVE MODE;

  SELECT count(*) INTO v_doubled
  FROM public.repocard card
  JOIN public.projectinfo with_id
    ON with_id.user_id = card.user_id
    AND with_id.github_repo_id = card.github_repo_id
  JOIN public.projectinfo with_name
    ON with_name.user_id = card.user_id
    AND with_name.repo_key = lower(card.repo_owner) || '/' || lower(card.repo_name)
    AND with_name.github_repo_id IS NULL;

  IF v_doubled > 0 THEN
    RAISE EXCEPTION '% card(s) have two rows in projectinfo', v_doubled
      USING DETAIL = 'One row has the GitHub id of the card, the other its name and no id. Nothing was changed. Merge or delete one row of each pair, then run the migration again.';
  END IF;

  -- With the rights of the caller: row level security keeps a user to their
  -- own rows, and user_id keeps the service role to those of the card's owner.
  CREATE OR REPLACE FUNCTION public.keep_memory_with_card()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path = pg_catalog, public
  AS $function$
  DECLARE
    v_key text := lower(NEW.repo_owner) || '/' || lower(NEW.repo_name);
    v_is_name_taken boolean;
  BEGIN
    IF TG_OP = 'INSERT' THEN
      UPDATE public.projectinfo memory
      SET repo_owner = NEW.repo_owner,
          repo_name = NEW.repo_name
      WHERE memory.user_id = NEW.user_id
        AND memory.github_repo_id = NEW.github_repo_id
        AND memory.repo_key <> v_key
        AND NOT EXISTS (
          SELECT 1 FROM public.projectinfo other
          WHERE other.user_id = NEW.user_id
            AND other.repo_key = v_key
        );
      RETURN NULL;
    END IF;

    -- The memory the card showed until now: the one with its id, or the one
    -- without an id that had its name
    UPDATE public.projectinfo
    SET github_repo_id = NEW.github_repo_id,
        repo_owner = NEW.repo_owner,
        repo_name = NEW.repo_name
    WHERE user_id = NEW.user_id
      AND (
        github_repo_id = NEW.github_repo_id
        OR (
          github_repo_id IS NULL
          AND repo_key = lower(OLD.repo_owner) || '/' || lower(OLD.repo_name)
        )
      );

    -- The unique index refuses the name when there was a memory to move. A
    -- card without one would show the row that has the name.
    SELECT EXISTS (
      SELECT 1 FROM public.projectinfo
      WHERE user_id = NEW.user_id
        AND repo_key = v_key
        AND github_repo_id IS DISTINCT FROM NEW.github_repo_id
    ) INTO v_is_name_taken;
    IF v_is_name_taken THEN
      RAISE EXCEPTION 'another repository has a memory with this name'
        USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NULL;
  END;
  $function$;

  CREATE OR REPLACE TRIGGER keep_memory_with_card
    AFTER INSERT OR UPDATE OF github_repo_id, repo_owner, repo_name
    ON public.repocard
    FOR EACH ROW
    WHEN (NEW.github_repo_id IS NOT NULL)
    EXECUTE FUNCTION public.keep_memory_with_card();

  ALTER TABLE public.projectinfo DISABLE TRIGGER update_projectinfo_updated_at;

  -- The card has its id, the memory with its name has none
  UPDATE public.projectinfo memory
  SET github_repo_id = card.github_repo_id
  FROM public.repocard card
  WHERE memory.github_repo_id IS NULL
    AND card.github_repo_id IS NOT NULL
    AND card.user_id = memory.user_id
    AND lower(card.repo_owner) || '/' || lower(card.repo_name) = memory.repo_key;

  -- The memory has the id of the card and another name, and the name is free
  UPDATE public.projectinfo memory
  SET repo_owner = card.repo_owner,
      repo_name = card.repo_name
  FROM public.repocard card
  WHERE card.user_id = memory.user_id
    AND card.github_repo_id = memory.github_repo_id
    AND lower(card.repo_owner) || '/' || lower(card.repo_name) <> memory.repo_key
    AND NOT EXISTS (
      SELECT 1 FROM public.projectinfo other
      WHERE other.user_id = card.user_id
        AND other.repo_key = lower(card.repo_owner) || '/' || lower(card.repo_name)
    );

  ALTER TABLE public.projectinfo ENABLE TRIGGER update_projectinfo_updated_at;
END
$migration$;
