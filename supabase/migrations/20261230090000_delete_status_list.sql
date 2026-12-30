-- ============================================================================
-- Delete A Column, But Never The Last One (issue #451)
-- ============================================================================
--
-- deleteStatusList read the columns of the board, refused the last one, and
-- deleted in a second request. Two deletions at the same moment, from two
-- tabs, both read two columns, and the board was left without any.
--
-- delete_status_list does both in one transaction, behind a lock on the row
-- of the board. The second call waits, reads the columns the first one left,
-- and refuses.
--
-- FOR NO KEY UPDATE: two calls for one board exclude each other, and so do a
-- call and ensure_default_status_lists (FOR UPDATE). A card or a column that
-- is added meanwhile does not wait, because its foreign key takes KEY SHARE.
--
-- The columns are locked too, in the order of their ids, which is the order of
-- swap_statuslist_positions. Without that a swap that held the column that is
-- left, while this function held the other, ended in a deadlock.
--
-- SECURITY INVOKER: the policies of board and statuslist decide whose column
-- goes. A board the caller cannot change matches no row, which is an error
-- here and not a deletion that reports success.
--
-- Rollback (new migration), after the app stopped calling it:
--   DROP FUNCTION public.delete_status_list(uuid, uuid);
-- ============================================================================

CREATE FUNCTION public.delete_status_list(
  p_status_list_id uuid,
  p_board_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_columns_left uuid[];
BEGIN
  -- Before the columns are read, so two calls cannot both see the same ones
  PERFORM 1
  FROM public.board AS b
  WHERE b.id = p_board_id
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'delete_status_list: no board of the caller has this id'
      USING ERRCODE = 'no_data_found';
  END IF;

  -- Every column of the board, the one to delete too, by id. Only a column
  -- that is locked here counts as left: nobody can delete it before the end of
  -- this transaction. FILTER and not WHERE, which could take the column to
  -- delete out of the inner query, and out of the lock.
  SELECT array_agg(locked.id) FILTER (WHERE locked.id <> p_status_list_id)
  INTO v_columns_left
  FROM (
    SELECT s.id
    FROM public.statuslist AS s
    WHERE s.board_id = p_board_id
    ORDER BY s.id
    FOR NO KEY UPDATE
  ) AS locked;

  IF v_columns_left IS NULL THEN
    RETURN false;
  END IF;

  -- The cards go with their column (repocard_status_id_fkey). A column that
  -- another tab deleted already matches no row, and is gone all the same.
  DELETE FROM public.statuslist AS s
  WHERE s.id = p_status_list_id
    AND s.board_id = p_board_id;

  -- A board with one column is drawn without it, so nobody sees where it
  -- stands. In the first cell the next column is made beside it. Asked in the
  -- same statement: a column that was added meanwhile has a cell of its own,
  -- and the one that was left is not alone any more.
  UPDATE public.statuslist AS s
  SET "order" = 0, grid_row = 0, grid_col = 0
  WHERE s.id = v_columns_left[1]
    AND (s.grid_row <> 0 OR s.grid_col <> 0)
    AND NOT EXISTS (
      SELECT 1
      FROM public.statuslist AS other
      WHERE other.board_id = p_board_id
        AND other.id <> s.id
    );

  RETURN true;
END;
$function$;

COMMENT ON FUNCTION public.delete_status_list(uuid, uuid) IS
  'Deletes a column with its cards. False, and nothing written, when it is the last one of the board.';

-- A function is executable by PUBLIC by default. anon and service_role are
-- named because Supabase grants them rights on new functions of this schema.
-- The same lines are in scripts/e2e-setup-databases.sh.
REVOKE ALL ON FUNCTION public.delete_status_list(uuid, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.delete_status_list(uuid, uuid)
  TO authenticated;
