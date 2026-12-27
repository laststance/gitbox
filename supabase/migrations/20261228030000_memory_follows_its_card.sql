-- ============================================================================
-- The memory of a repository follows its card (issues #347 and #368)
-- ============================================================================
--
-- A projectinfo row belongs to a repository: by github_repo_id once GitHub has
-- confirmed it, by its name until then. Its id and its name were written apart
-- from those of the card, and went out of step:
--
--   - A card had its id, its memory had none. When the repository is renamed
--     and another one takes the name, the note, the links and an approved v1
--     plan show on that other one.
--   - A card had the new name of its repository, its memory the old one. Row
--     level security refused every write to such a row that did not rename it,
--     so the owner could not approve the v1 plan.
--   - A card could not take the new name of its repository in the app: the
--     memory had to be renamed first, and row level security refused that too.
--
-- 1. The trigger. When a card with an id is added, or gets its id, or changes
--    its name, the memory of its repository takes the id and the name of the
--    card in the same transaction. When another row holds the name, an update
--    of the card is refused with 23505, or the card would show what belongs to
--    another repository. An insert is not refused: what is saved for a
--    repository without a card must not keep another one off the board.
-- 2. The policy. A user writes a row of their own when it has a GitHub id, or
--    when a card of theirs has its name. The rule that the name of a row with
--    an id must be the name of the card is gone: the trigger keeps them equal
--    where it can, and where it cannot the owner still has to be able to write.
-- 3. The computed relationship. A card with an id whose name is also that of a
--    row without an id read either of the two. The row with its id wins now.
-- 4. The data on production (2026-12-28). 17 of the 18 cards without an id get
--    it. Each was compared with GitHub by hand: the repository has the name of
--    the card and is older than the card. GitHub answers 404 for the 18th. Any
--    other database has none of these cards. Five memories without an id take
--    the one of their card, and one memory takes the name of its card.
--    updated_at stays: the browser drops the draft of a note that was saved
--    after it, and the list of boards shows when a card changed.
--
-- Refuses before the first write when a repository would have two cards or two
-- memories. One statement, and re-runnable.
--
-- Rollback (new migration):
--   DROP TRIGGER keep_memory_with_card ON public.repocard;
--   DROP FUNCTION public.keep_memory_with_card();
--   and the policy and projectinfo(repocard) as in
--   20261016080200_repository_identity_by_github_id.sql.
-- ============================================================================

DO $migration$
DECLARE
  v_doubled integer;
  v_cards integer;
  v_memories integer;
  v_names integer;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  LOCK TABLE public.repocard, public.projectinfo IN ACCESS EXCLUSIVE MODE;

  CREATE TEMP TABLE confirmed_card ON COMMIT DROP AS
  SELECT card_id::uuid, github_repo_id::bigint
  FROM (VALUES
    ('018d2690-b29b-4ba0-8a39-cad7be7b8832', 488531655),
    ('07bb6ede-41ea-4e13-89e1-d2672a61fc2e', 1241312668),
    ('0bf48452-ab30-4473-9915-60b3968f9ae9', 429537032),
    ('235ccb0d-0927-47a1-9076-442c3df5e9c1', 1361722560),
    ('2ab023b3-301c-43f4-813d-79164ebea35e', 1358994592),
    ('35b4787d-62c5-4e89-b75e-4e12ebc7f2a9', 1145615810),
    ('371e65bb-c17f-409d-aafe-f5ed607b806a', 1144230687),
    ('405141e3-b692-4724-832b-d4a982cc6a7f', 1026200922),
    ('5a7bc33d-91cf-4733-ab48-7c8e2d9f7b1d', 1017106100),
    ('794751f1-e336-42ed-a301-4b197bfd03fc', 1090325188),
    ('7d82f796-a190-4687-be40-d2e49481b1e9', 1103920685),
    ('811d99ff-9b68-424a-98c7-c27c3c29c44d', 1117391717),
    ('904aa7e2-f772-4e75-b45a-ba96782931ca', 1150963555),
    ('9a15bd3b-834f-4b63-9206-e6a532ea2a37', 789714720),
    ('bd507224-8ae6-421a-97f1-b9de8babded7', 980939475),
    ('cb859e86-7a0b-41dd-bf32-6e9459183e77', 499348546),
    ('ebcf925b-71c7-48dc-8cb1-a1d5fa1ec46e', 423658368)
  ) AS confirmed (card_id, github_repo_id);

  WITH card AS (
    SELECT repocard.user_id,
      lower(repocard.repo_owner) || '/' || lower(repocard.repo_name) AS repo_key,
      coalesce(repocard.github_repo_id, confirmed.github_repo_id) AS github_repo_id
    FROM public.repocard
    LEFT JOIN confirmed_card confirmed ON confirmed.card_id = repocard.id
  )
  SELECT
    (
      SELECT count(*)
      FROM card
      JOIN public.projectinfo with_id
        ON with_id.user_id = card.user_id
        AND with_id.github_repo_id = card.github_repo_id
      JOIN public.projectinfo with_name
        ON with_name.user_id = card.user_id
        AND with_name.repo_key = card.repo_key
        AND with_name.github_repo_id IS NULL
    ) + (
      SELECT count(*) - count(DISTINCT (card.user_id, card.github_repo_id))
      FROM card
      WHERE card.github_repo_id IS NOT NULL
    )
  INTO v_doubled;

  IF v_doubled > 0 THEN
    RAISE EXCEPTION '% repositories would have two cards or two rows in projectinfo', v_doubled
      USING DETAIL = 'Two rows of one user have or would get the same github_repo_id. Nothing was changed. Merge or delete one of each pair, then run the migration again.';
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
      -- The memory with its id, or the one without an id that has its name,
      -- while no other row has that name or that id
      UPDATE public.projectinfo memory
      SET github_repo_id = NEW.github_repo_id,
          repo_owner = NEW.repo_owner,
          repo_name = NEW.repo_name
      WHERE memory.user_id = NEW.user_id
        AND (
          (memory.github_repo_id = NEW.github_repo_id AND memory.repo_key <> v_key)
          OR (memory.github_repo_id IS NULL AND memory.repo_key = v_key)
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.projectinfo other
          WHERE other.user_id = NEW.user_id
            AND other.id <> memory.id
            AND (
              other.repo_key = v_key
              OR other.github_repo_id = NEW.github_repo_id
            )
        );
      RETURN NULL;
    END IF;

    -- The memory the card showed until now: the one with its id, or else the
    -- one without an id that had its name
    UPDATE public.projectinfo memory
    SET github_repo_id = NEW.github_repo_id,
        repo_owner = NEW.repo_owner,
        repo_name = NEW.repo_name
    WHERE memory.user_id = NEW.user_id
      AND (
        memory.github_repo_id = NEW.github_repo_id
        OR (
          memory.github_repo_id IS NULL
          AND memory.repo_key = lower(OLD.repo_owner) || '/' || lower(OLD.repo_name)
          AND NOT EXISTS (
            SELECT 1 FROM public.projectinfo other
            WHERE other.user_id = NEW.user_id
              AND other.github_repo_id = NEW.github_repo_id
          )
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

  DROP POLICY IF EXISTS "Users can manage their project info" ON public.projectinfo;

  CREATE POLICY "Users can manage their project info"
    ON public.projectinfo FOR ALL
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (
      user_id = (SELECT auth.uid())
      AND (
        github_repo_id IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM public.repocard card
          WHERE card.user_id = (SELECT auth.uid())
            AND lower(card.repo_owner) = lower(projectinfo.repo_owner)
            AND lower(card.repo_name) = lower(projectinfo.repo_name)
        )
      )
    );

  -- Same signature as the function it replaces, so the existing grants stand
  CREATE OR REPLACE FUNCTION public.projectinfo(public.repocard)
    RETURNS SETOF public.projectinfo
    ROWS 1
    LANGUAGE sql
    STABLE
    SECURITY INVOKER
    SET search_path = pg_catalog, public
  AS $function$
    SELECT memory.*
    FROM public.projectinfo memory
    WHERE memory.user_id = $1.user_id
      AND (
        memory.github_repo_id = $1.github_repo_id
        OR (
          ($1.github_repo_id IS NULL OR memory.github_repo_id IS NULL)
          AND memory.repo_key = lower($1.repo_owner) || '/' || lower($1.repo_name)
        )
      )
    -- The one with its id first
    ORDER BY memory.github_repo_id = $1.github_repo_id DESC NULLS LAST
    LIMIT 1
  $function$;

  ALTER TABLE public.repocard DISABLE TRIGGER update_repocard_updated_at;
  ALTER TABLE public.projectinfo DISABLE TRIGGER update_projectinfo_updated_at;

  -- The trigger above gives their memories the id too
  UPDATE public.repocard card
  SET github_repo_id = confirmed.github_repo_id
  FROM confirmed_card confirmed
  WHERE card.id = confirmed.card_id
    AND card.github_repo_id IS NULL;
  GET DIAGNOSTICS v_cards = ROW_COUNT;

  -- The card has its id, the memory with its name has none
  UPDATE public.projectinfo memory
  SET github_repo_id = card.github_repo_id
  FROM public.repocard card
  WHERE memory.github_repo_id IS NULL
    AND card.github_repo_id IS NOT NULL
    AND card.user_id = memory.user_id
    AND lower(card.repo_owner) || '/' || lower(card.repo_name) = memory.repo_key;
  GET DIAGNOSTICS v_memories = ROW_COUNT;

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
  GET DIAGNOSTICS v_names = ROW_COUNT;

  ALTER TABLE public.projectinfo ENABLE TRIGGER update_projectinfo_updated_at;
  ALTER TABLE public.repocard ENABLE TRIGGER update_repocard_updated_at;

  RAISE NOTICE 'ids: % cards, % memories besides theirs; names: % memories',
    v_cards, v_memories, v_names;
END
$migration$;
