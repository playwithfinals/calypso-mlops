CREATE TABLE public.community_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wmo text NOT NULL,
  question text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 400),
  answer text NOT NULL CHECK (char_length(answer) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.community_questions TO anon, authenticated;
GRANT ALL ON public.community_questions TO service_role;

ALTER TABLE public.community_questions ENABLE ROW LEVEL SECURITY;

-- Anyone can read the public question log. Rows are only written by the
-- server after a real answer is generated, so there is no insert policy.
CREATE POLICY "Community questions are public"
  ON public.community_questions FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE INDEX community_questions_created_at_idx ON public.community_questions (created_at DESC);