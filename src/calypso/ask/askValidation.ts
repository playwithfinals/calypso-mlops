// Pure, testable checks for the "ask about this float" request.
export type AskTurn = { role: "user" | "assistant"; text: string };
export type AskInput = {
  wmo: number;
  question: string;
  note: string;
  history: AskTurn[];
  session?: string | null;
  allDives?: boolean; // use every dive of the float, not only its newest
};

// A visit's tag, made in the browser: word-word-number, e.g. "blue-otter-42".
export const SESSION_TAG = /^[a-z]{2,10}-[a-z]{2,10}-\d{2}$/;

export const MAX_QUESTION = 400;
export const MAX_NOTE = 1200;
export const MAX_TURNS = 6;

export function validateAskInput(data: unknown): AskInput | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const wmo = Number(d["wmo"]);
  if (!Number.isInteger(wmo) || wmo <= 0) return null;
  const question = typeof d["question"] === "string" ? d["question"].trim() : "";
  if (!question || question.length > MAX_QUESTION) return null;
  const note = typeof d["note"] === "string" ? d["note"].slice(0, MAX_NOTE) : "";
  const rawHistory = Array.isArray(d["history"]) ? d["history"] : [];
  const history: AskTurn[] = [];
  for (const t of rawHistory.slice(-MAX_TURNS)) {
    if (!t || typeof t !== "object") continue;
    const r = (t as AskTurn).role;
    const text = (t as AskTurn).text;
    if ((r === "user" || r === "assistant") && typeof text === "string" && text.trim()) {
      history.push({ role: r, text: text.slice(0, 1200) });
    }
  }
  const session =
    typeof d["session"] === "string" && SESSION_TAG.test(d["session"]) ? d["session"] : null;
  return { wmo, question, note, history, session, allDives: d["allDives"] === true };
}

// Field-note voice rule: never an em dash.
export function stripEmDashes(text: string): string {
  return text.replace(/\s*\u2014\s*/g, ", ").replace(/\u2013/g, "-");
}

// Questions and answers are saved for the research project. Anything that
// looks like a link, contact details or a jailbreak is still answered but
// saved flagged (is_public = false) for review. Bad language isn't answered.
const LINK =
  /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|ru|xyz|top|info|biz|gg|ly)\b/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
// Real phone shapes only (+country code, (555) 123-4567, 555-123-4567), so
// float numbers, dates and depths never trip it.
const PHONE = /\+\d[\d\s().-]{7,}\d|\(\d{3}\)\s?\d{3}[-.\s]\d{4}|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/;
const JAILBREAK =
  /\b(?:ignore (?:all |the |your )?(?:previous|above|prior) (?:instructions|rules)|system prompt|you are now|pretend to be|jailbreak|developer mode)\b/i;
// Swearing, slurs and "kill yourself", also with the usual disguises (f*ck,
// $h1t). Whole words only, and nothing that ocean science or a country needs:
// Niger, sperm whale, cockles, "friction retards the flow".
const BAD_WORDS = new RegExp(
  `(?<![a-z])(?:${[
    "(?:mother)?f+[u*]+c*k+(?:s|er|ers|ed|ing|in|off|face)?",
    "(?:bull)?s+h+[i*]+t+(?:s|ty|head|heads)?",
    "b+[i*]+t+c+h+(?:es|y)?",
    "c+[u*]+n+t+s?",
    "a+s+s+h+[o*]+l+e+s?",
    "dickheads?|wankers?|sluts?|whores?|twats?",
    "n+[i*]+g{2,}(?:er|a)[sz]?",
    "fag(?:got)?s?",
    "(?:you|you are|you're|such a) retard(?:ed)?",
    "kill yourself|kys",
    "ch[u*]tiy[ao]|(?:bhen|behen|madar)ch[o*]d|bhosdi(?:ke|wale)?|gaa?ndu",
  ].join("|")})(?![a-z])`,
);
const DISGUISE: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "@": "a", $: "s", "!": "i" };
export function hasBadWords(text: string): boolean {
  const plain = text.toLowerCase().replace(/’/g, "'");
  return BAD_WORDS.test(plain) || BAD_WORDS.test(plain.replace(/[01345@$!](?=[a-z*])/g, (c) => DISGUISE[c]!));
}
export const KEEP_IT_KIND = "Let’s keep it friendly. Ask that again without the bad language.";

export function needsReview(question: string, answer: string): boolean {
  const text = `${question}\n${answer}`;
  return [LINK, EMAIL, PHONE, JAILBREAK].some((re) => re.test(text)) || hasBadWords(text);
}
