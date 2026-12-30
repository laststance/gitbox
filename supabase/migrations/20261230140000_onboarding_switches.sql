-- ============================================================================
-- Migration: whether the onboarding of a page is offered
-- ============================================================================
-- Issue #464. Five pages have an onboarding. The button that plays it stands
-- beside the title until the user has seen the last step, or turns it off in
-- the settings, where it can be turned on again.
--
-- One column for each page, as the switches of the pages (#457): two tabs that
-- finish two onboardings do not undo each other.
--
-- On for everyone, existing users too. The default is a constant, so the table
-- is not written anew. The policies and the rights of the table cover new
-- columns. A user without a row has every onboarding on.
--
-- Until the app of #464 is out, nothing reads these columns.
-- ============================================================================

ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS show_onboarding_inbox   boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_onboarding_focus   boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_onboarding_cockpit boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_onboarding_vigil   boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_onboarding_boards  boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.user_settings.show_onboarding_inbox IS 'Whether Repository Inbox shows the button that plays its onboarding';
COMMENT ON COLUMN public.user_settings.show_onboarding_focus IS 'Whether Focus Board shows the button that plays its onboarding';
COMMENT ON COLUMN public.user_settings.show_onboarding_cockpit IS 'Whether Project Cockpit shows the button that plays its onboarding';
COMMENT ON COLUMN public.user_settings.show_onboarding_vigil IS 'Whether Vigil shows the button that plays its onboarding';
COMMENT ON COLUMN public.user_settings.show_onboarding_boards IS 'Whether Boards shows the button that plays its onboarding';
