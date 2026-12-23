-- ============================================================================
-- The token of an AI agent opens no table
-- ============================================================================
--
-- An agent that a user lets connect gets a token from the OAuth server of
-- Supabase Auth. To the database that token is the user: same auth.uid(), same
-- role. Sent to the REST API, it would read and write every row of the user
-- past the rules of the MCP server (/api/mcp): approve a v1 plan, delete a
-- board. Only the claim client_id tells it from a browser session, which never
-- carries it.
--
-- Each table gets one restrictive policy. It is added to the policies that are
-- there with AND, so a browser session sees what it saw, and a token with a
-- client_id reads no row and writes none. The view saved_repository_mark and
-- every function a signed-in user may run use the caller's rights, so the
-- policies reach them too. The MCP server is not affected: it checks the token
-- itself and works with the service role.
--
-- A table that is added later needs the same policy:
-- e2e/logged-in/agent-token-data-access.spec.ts fails for a table it does not
-- know.
--
-- One transaction (a DO block). Safe to run again.
--
-- Rollback (new migration), only while the OAuth server is switched off:
--   DROP POLICY <table>_refuses_oauth_clients ON public.<table>;  -- six times
-- ============================================================================

DO $migration$
DECLARE
  v_table text;
BEGIN
  -- A new policy locks its table: give up rather than hold up every read
  PERFORM set_config('lock_timeout', '5s', true);

  FOREACH v_table IN ARRAY ARRAY[
    'board',
    'statuslist',
    'repocard',
    'projectinfo',
    'user_link_presets',
    'user_settings'
  ]
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.%I',
      v_table || '_refuses_oauth_clients', v_table
    );
    EXECUTE format(
      $policy$
        CREATE POLICY %I ON public.%I
          AS RESTRICTIVE FOR ALL TO public
          USING ((SELECT auth.jwt() ->> 'client_id') IS NULL)
          WITH CHECK ((SELECT auth.jwt() ->> 'client_id') IS NULL)
      $policy$,
      v_table || '_refuses_oauth_clients', v_table
    );
  END LOOP;
END
$migration$;
