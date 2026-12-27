-- ============================================================================
-- What a user decided about a GitHub repository (issue #376)
-- ============================================================================
--
-- One row for each user and GitHub repository: its stage, its priority and its
-- next action. The key is the id GitHub gives the repository, so the row stays
-- when the repository is renamed, moves to another board or stands on no board.
-- projectinfo cannot hold this: it takes a row only for a repository that has
-- a card. A repository without a row here is in the stage Inbox.
--
-- src/lib/portfolio/model.ts holds the same stages, priorities and limit.
-- repository-portfolio-constraints.test.ts compares them with this file, so
-- change both together, here by a new migration.
--
-- A visitor without a session has no right on this table. The dump behind the
-- databases of `pnpm e2e:parallel` carries no rights, so
-- scripts/e2e-setup-databases.sh repeats the REVOKE and the GRANTs.
--
-- Rollback (new migration):
--   DROP TABLE public.repository_portfolio;
-- ============================================================================

CREATE TABLE public.repository_portfolio (
  user_id uuid NOT NULL DEFAULT auth.uid()
    REFERENCES auth.users (id) ON DELETE CASCADE,
  github_repo_id bigint NOT NULL,
  stage text NOT NULL DEFAULT 'Inbox',
  priority text NOT NULL DEFAULT 'Normal',
  next_action text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, github_repo_id),
  CONSTRAINT repository_portfolio_github_repo_id_positive
    CHECK (github_repo_id > 0),
  CONSTRAINT repository_portfolio_stage_known
    CHECK (stage IN (
      'Inbox', 'Active', 'Polish', 'Waiting', 'Someday',
      'Paused', 'Maintenance', 'Done', 'Archived'
    )),
  CONSTRAINT repository_portfolio_priority_known
    CHECK (priority IN ('High', 'Normal', 'Low')),
  CONSTRAINT repository_portfolio_next_action_length
    CHECK (char_length(next_action) <= 280)
);

COMMENT ON TABLE public.repository_portfolio IS
  'Stage, priority and next action a user gave a GitHub repository';

CREATE TRIGGER update_repository_portfolio_updated_at
  BEFORE UPDATE ON public.repository_portfolio
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.repository_portfolio ENABLE ROW LEVEL SECURITY;

-- The default rights of the schema give a visitor SELECT, and a signed-in user
-- more than the four rights below
REVOKE ALL ON TABLE public.repository_portfolio
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.repository_portfolio
  TO authenticated;
GRANT ALL ON TABLE public.repository_portfolio TO service_role;

CREATE POLICY repository_portfolio_owner ON public.repository_portfolio
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- The token of an AI agent opens no table: see
-- 20261223120000_refuse_oauth_client_tokens.sql
CREATE POLICY repository_portfolio_refuses_oauth_clients
  ON public.repository_portfolio
  AS RESTRICTIVE FOR ALL TO public
  USING ((SELECT auth.jwt() ->> 'client_id') IS NULL)
  WITH CHECK ((SELECT auth.jwt() ->> 'client_id') IS NULL);
