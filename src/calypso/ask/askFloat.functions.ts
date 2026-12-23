import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { hasBadWords, KEEP_IT_KIND, needsReview, validateAskInput } from "./askValidation";
import { askAboutFloat } from "./askFloat.server";
import { askLimitError, clientKey } from "./rateLimit.server";

// A visitor's question about one float. The server looks the float up in
// the bundled data, so the model only sees real numbers. Answers are
// saved to community_questions (private; only this server code writes
// there). Ones that look like links, contact details, jailbreaks or abuse
// are saved with is_public = false so they're set aside for review. Each
// row also keeps the visit's random tag.
export const requestFloatAnswer = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => {
    const valid = validateAskInput(data);
    if (!valid) throw new Error("invalid question");
    return valid;
  })
  .handler(async ({ data }) => {
    const request = getRequest();
    if (hasBadWords(data.question)) return { error: KEEP_IT_KIND };
    // Reject excess attempts before fetching float data or calling the model.
    const limitError = askLimitError(clientKey(request), data.session);
    if (limitError) return { error: limitError };
    const res = await askAboutFloat(data);
    // Only real answers from the model are saved.
    if (!("answer" in res) || res.byRules) return res;
    let saved = false;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const question = data.question.trim().slice(0, 400);
      const answer = res.answer.slice(0, 2000);
      const isPublic = !needsReview(question, answer);
      const row = { wmo: String(data.wmo), question, answer, is_public: isPublic };
      const who = { session_tag: data.session ?? null };
      // session_tag is a newer column; if the table doesn't have it yet, save
      // the question without it.
      let { error } = await supabaseAdmin
        .from("community_questions")
        .insert({ ...row, ...who } as typeof row);
      if (error) ({ error } = await supabaseAdmin.from("community_questions").insert(row));
      saved = !error && isPublic;
    } catch {
      saved = false;
    }
    return { ...res, saved };
  });
