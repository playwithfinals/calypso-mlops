ALTER TABLE public.community_questions
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT true;

DROP POLICY IF EXISTS "Community questions are public" ON public.community_questions;

CREATE POLICY "Published community questions are readable"
  ON public.community_questions
  FOR SELECT
  TO anon, authenticated
  USING (is_public = true);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.community_questions FROM anon, authenticated;
GRANT SELECT ON public.community_questions TO anon, authenticated;
GRANT ALL ON public.community_questions TO service_role;