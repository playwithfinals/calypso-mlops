DROP POLICY IF EXISTS "Published community questions are readable" ON public.community_questions;
REVOKE ALL ON public.community_questions FROM anon, authenticated;
GRANT ALL ON public.community_questions TO service_role;