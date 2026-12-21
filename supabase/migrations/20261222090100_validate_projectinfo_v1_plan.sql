-- Validate the v1 plan checks outside the migration that added them.
--
-- Adding a check and scanning every row in one transaction holds the lock
-- that blocks reads and writes for the whole scan. NOT VALID already refuses
-- a new bad plan. This scan allows reads and writes. No row held a plan when
-- the columns were added, so it accepts the rows that are already stored.
--
-- Re-runnable. Validating a constraint that is already valid succeeds.

ALTER TABLE public.projectinfo
  VALIDATE CONSTRAINT projectinfo_v1_definition_length;
ALTER TABLE public.projectinfo
  VALIDATE CONSTRAINT projectinfo_v1_steps_shape;
ALTER TABLE public.projectinfo
  VALIDATE CONSTRAINT projectinfo_v1_plan_has_definition;
ALTER TABLE public.projectinfo
  VALIDATE CONSTRAINT projectinfo_v1_no_steps_has_proof;
ALTER TABLE public.projectinfo
  VALIDATE CONSTRAINT projectinfo_v1_links_https;
ALTER TABLE public.projectinfo
  VALIDATE CONSTRAINT projectinfo_v1_done_is_complete;
