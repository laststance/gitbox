-- ============================================================================
-- Merge Board Settings (issue #371)
-- ============================================================================
--
-- board.settings is one JSON column that two server actions change: the Cards
-- tab of Board Settings writes cardDisplay, the subtitle switch writes
-- showSubtitle. Each one read the column, changed its part and wrote the
-- whole column back, so a save between that read and that write was lost.
--
-- merge_board_settings writes only the keys it is given, in one UPDATE. A
-- second call for the same board waits for the first one, and PostgreSQL then
-- reads the row again before it works out the new value: both changes stay.
--
-- It merges three levels, because a setting can be set on its own on each:
--   the top (showSubtitle), cardDisplay, and cardDisplay.commentText.
-- Which keys and values are allowed is checked by boardSettingsSchema
-- (src/lib/validations/board.ts). The function checks the shape only.
--
-- SECURITY INVOKER: the policies of board decide whose board can change.
-- A board the caller cannot change matches no row, which is an error here
-- and not a save that reports success.
--
-- Rollback (new migration), after the app stopped calling it:
--   DROP FUNCTION public.merge_board_settings(uuid, jsonb);
-- ============================================================================

CREATE FUNCTION public.merge_board_settings(
  p_board_id uuid,
  p_patch jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_settings jsonb;
BEGIN
  -- An object merged with a text or a number becomes a list, so each level
  -- that is sent has to be an object. A level that is left out reads as NULL.
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object'
    OR COALESCE(jsonb_typeof(p_patch->'cardDisplay'), 'object') <> 'object'
    OR COALESCE(jsonb_typeof(p_patch#>'{cardDisplay,commentText}'), 'object') <> 'object'
  THEN
    RAISE EXCEPTION 'merge_board_settings: p_patch, its cardDisplay and its commentText must be objects'
      USING ERRCODE = 'check_violation';
  END IF;

  -- The stored value is read inside this statement only. A stored level that
  -- is no object (or is missing) counts as empty.
  UPDATE public.board AS b
  SET settings =
    CASE WHEN jsonb_typeof(b.settings) = 'object'
      THEN b.settings ELSE '{}'::jsonb END
    || p_patch
    || CASE WHEN p_patch ? 'cardDisplay' THEN
      jsonb_build_object(
        'cardDisplay',
        CASE WHEN jsonb_typeof(b.settings->'cardDisplay') = 'object'
          THEN b.settings->'cardDisplay' ELSE '{}'::jsonb END
        || (p_patch->'cardDisplay')
        || CASE WHEN p_patch->'cardDisplay' ? 'commentText' THEN
          jsonb_build_object(
            'commentText',
            CASE WHEN jsonb_typeof(b.settings#>'{cardDisplay,commentText}') = 'object'
              THEN b.settings#>'{cardDisplay,commentText}' ELSE '{}'::jsonb END
            || (p_patch#>'{cardDisplay,commentText}')
          )
          ELSE '{}'::jsonb END
      )
      ELSE '{}'::jsonb END
  WHERE b.id = p_board_id
  RETURNING b.settings INTO v_settings;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'merge_board_settings: no board of the caller has this id'
      USING ERRCODE = 'no_data_found';
  END IF;

  RETURN v_settings;
END;
$function$;

COMMENT ON FUNCTION public.merge_board_settings(uuid, jsonb) IS
  'Writes the given keys of board.settings and leaves the others. Returns the stored settings.';

-- A function is executable by PUBLIC by default. anon and service_role are
-- named because Supabase grants them rights on new functions of this schema.
-- The same lines are in scripts/e2e-setup-databases.sh.
REVOKE ALL ON FUNCTION public.merge_board_settings(uuid, jsonb)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.merge_board_settings(uuid, jsonb)
  TO authenticated;
