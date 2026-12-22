-- ============================================================================
-- The v1 plan of a repository: six columns on projectinfo
-- ============================================================================
--
-- A v1 plan says when a repository is finished: one sentence and at most
-- three steps. An agent writes it as a draft through the MCP endpoint, the
-- owner approves it on the card, and the card shows what is left. It belongs
-- to the repository, as the note does, so it stays when the card is removed.
-- Design: docs/designs/GitBox v1完成トリアージ（Vigil統合）.md
--
-- Row level security lets the owner write the row without the app in front
-- of it, and the MCP endpoint writes it with the service role. So the table
-- refuses a bad plan itself, whoever writes it:
--
--   projectinfo_v1_definition_length   1 to 280 characters, stored trimmed
--   projectinfo_v1_steps_shape         at most 3 objects of a text (1 to 120
--                                      characters, stored trimmed) and a
--                                      boolean done, and no two with the same
--                                      text
--   projectinfo_v1_plan_has_definition nothing else is set without one
--   projectinfo_v1_no_steps_has_proof  a plan without steps links a CI run
--   projectinfo_v1_links_https         the card prints both links as an
--                                      address, so no other scheme is stored
--   projectinfo_v1_done_is_complete    a done date needs the approval and no
--                                      step that is still open
--
-- Stored trimmed: a text neither starts nor ends with one of the 25
-- characters JavaScript's String.prototype.trim() removes (tab, line breaks,
-- the Unicode spaces, U+FEFF), the bracket expression in both checks below.
-- So a text of only blanks is refused, and two texts are the same exactly
-- when they are the same after trimming, as the design defines a step.
--
-- The numbers 280, 120, 3 and 2048 are also V1_DEFINITION_MAX_LENGTH,
-- V1_STEP_MAX_LENGTH, V1_STEPS_MAX and V1_LINK_MAX_LENGTH in
-- src/lib/validations/project-info.ts. v1-plan-limits.test.ts reads this file
-- and fails when one of them differs.
--
-- Every stored row passes with the defaults, so this counts and refuses
-- nothing. The checks are added NOT VALID: scanning the table here would hold
-- the lock that blocks reads. The next migration validates them.
--
-- One transaction (a DO block). A second run returns at once.
--
-- Rollback (new migration):
--   ALTER TABLE public.projectinfo
--     DROP COLUMN v1_definition, DROP COLUMN v1_steps,
--     DROP COLUMN v1_proof_url, DROP COLUMN v1_release_url,
--     DROP COLUMN v1_approved_at, DROP COLUMN v1_done_at;
--   DROP FUNCTION public.projectinfo_v1_steps_are_valid(jsonb);
-- ============================================================================

DO $migration$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);

  -- Done before: a second run changes nothing
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute
    WHERE attrelid = 'public.projectinfo'::regclass
      AND attname = 'v1_definition'
      AND NOT attisdropped
  ) THEN
    RETURN;
  END IF;

  ALTER TABLE public.projectinfo
    ADD COLUMN v1_definition text,
    ADD COLUMN v1_steps jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN v1_proof_url text,
    ADD COLUMN v1_release_url text,
    ADD COLUMN v1_approved_at timestamptz,
    ADD COLUMN v1_done_at timestamptz;

  COMMENT ON COLUMN public.projectinfo.v1_definition IS
    'What a user can do when the repository is v1, in one sentence. NULL: the repository has no v1 plan.';
  COMMENT ON COLUMN public.projectinfo.v1_steps IS
    'What is left until v1: 0 to 3 of { "text": string, "done": boolean }.';
  COMMENT ON COLUMN public.projectinfo.v1_proof_url IS
    'The CI run that built and tested the default branch. Required when the plan has no steps.';
  COMMENT ON COLUMN public.projectinfo.v1_release_url IS
    'The closing release, saved when an agent marks the plan done.';
  COMMENT ON COLUMN public.projectinfo.v1_approved_at IS
    'When the owner approved the plan. NULL: the plan is a draft.';
  COMMENT ON COLUMN public.projectinfo.v1_done_at IS
    'When the repository was marked v1 done.';

  -- A check constraint cannot hold a subquery, so the steps are read by a
  -- function, as repocard_meta_is_display_metadata reads a card's meta.
  CREATE OR REPLACE FUNCTION public.projectinfo_v1_steps_are_valid(p_steps jsonb)
  RETURNS boolean
  LANGUAGE sql
  IMMUTABLE
  SET search_path = pg_catalog
  AS $function$
    SELECT CASE
      WHEN p_steps IS NULL OR jsonb_typeof(p_steps) <> 'array' THEN false
      WHEN jsonb_array_length(p_steps) = 0 THEN true
      WHEN jsonb_array_length(p_steps) > 3 THEN false
      ELSE (
        SELECT
          bool_and(
            CASE
              WHEN jsonb_typeof(step) <> 'object' THEN false
              -- A missing key reads as SQL null, which no comparison catches
              WHEN jsonb_typeof(step -> 'text') IS DISTINCT FROM 'string'
                THEN false
              WHEN jsonb_typeof(step -> 'done') IS DISTINCT FROM 'boolean'
                THEN false
              -- Nothing beside the two keys, so a row has a known size
              WHEN step - 'text' - 'done' <> '{}'::jsonb THEN false
              -- Stored trimmed: no blank at either end, so a text of only
              -- blanks is refused too
              ELSE (step ->> 'text') <> ''
                AND (step ->> 'text') !~ '^[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]|[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]$'
                AND char_length(step ->> 'text') <= 120
            END
          )
          -- A step is addressed by its text
          AND count(DISTINCT step ->> 'text') = count(*)
        FROM jsonb_array_elements(p_steps) AS step
      )
    END
  $function$;

  -- The checks call the function as the writer, so both writers need it. A
  -- visitor does not: without this it would be an endpoint at /rpc.
  REVOKE ALL ON FUNCTION public.projectinfo_v1_steps_are_valid(jsonb)
    FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.projectinfo_v1_steps_are_valid(jsonb)
    TO authenticated, service_role;

  ALTER TABLE public.projectinfo
    ADD CONSTRAINT projectinfo_v1_definition_length CHECK (
      v1_definition IS NULL
      OR (
        v1_definition <> ''
        AND v1_definition !~ '^[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]|[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]$'
        AND char_length(v1_definition) <= 280
      )
    ) NOT VALID,
    ADD CONSTRAINT projectinfo_v1_steps_shape CHECK (
      public.projectinfo_v1_steps_are_valid(v1_steps)
    ) NOT VALID,
    ADD CONSTRAINT projectinfo_v1_plan_has_definition CHECK (
      v1_definition IS NOT NULL
      OR (
        v1_steps = '[]'::jsonb
        AND v1_proof_url IS NULL
        AND v1_release_url IS NULL
        AND v1_approved_at IS NULL
        AND v1_done_at IS NULL
      )
    ) NOT VALID,
    ADD CONSTRAINT projectinfo_v1_no_steps_has_proof CHECK (
      v1_definition IS NULL
      OR v1_steps <> '[]'::jsonb
      OR v1_proof_url IS NOT NULL
    ) NOT VALID,
    ADD CONSTRAINT projectinfo_v1_links_https CHECK (
      (
        v1_proof_url IS NULL
        OR (v1_proof_url ~ '^https://.' AND char_length(v1_proof_url) <= 2048)
      )
      AND (
        v1_release_url IS NULL
        OR (
          v1_release_url ~ '^https://.'
          AND char_length(v1_release_url) <= 2048
        )
      )
    ) NOT VALID,
    ADD CONSTRAINT projectinfo_v1_done_is_complete CHECK (
      v1_done_at IS NULL
      OR (
        v1_approved_at IS NOT NULL
        AND NOT v1_steps @> '[{"done": false}]'::jsonb
      )
    ) NOT VALID;
END
$migration$;
