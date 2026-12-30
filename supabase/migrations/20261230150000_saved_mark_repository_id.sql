-- Which repository a mark of the Add Repositories picker is about (issue #480).
--
-- The picker found the mark by name. A repository that was renamed on GitHub
-- while it was on no board had none, and another one that took the old name
-- showed what is saved for the first. GitHub's id tells the two apart.
--
-- The column is added at the end, so CREATE OR REPLACE keeps the view with its
-- rights, and the build before this one goes on reading it. No row is written.

CREATE OR REPLACE VIEW public.saved_repository_mark
WITH (security_invoker = true) AS
SELECT
  mark.id,
  mark.user_id,
  mark.repo_owner,
  mark.repo_name,
  mark.has_note,
  mark.link_count,
  mark.has_comment,
  mark.github_repo_id
FROM (
  SELECT
    p.id,
    p.user_id,
    p.repo_owner,
    p.repo_name,
    public.projectinfo_note_holds_text(p.note) AS has_note,
    public.projectinfo_link_count(p.links) AS link_count,
    (p.comment IS NOT NULL AND btrim(p.comment) <> '') AS has_comment,
    p.github_repo_id
  FROM public.projectinfo p
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.repocard r
    WHERE r.user_id = p.user_id
      AND lower(r.repo_owner) = lower(p.repo_owner)
      AND lower(r.repo_name) = lower(p.repo_name)
  )
) AS mark
WHERE mark.has_note OR mark.link_count > 0 OR mark.has_comment;

-- Back: DROP VIEW and the CREATE VIEW of 20261016191000_saved_repository_mark.sql
-- with its REVOKE and GRANT. No data is involved.
