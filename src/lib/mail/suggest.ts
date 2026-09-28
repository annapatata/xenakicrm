// Picks the 1-3 standard emails that best answer an incoming message, with a rough probability.
// Pure function (no I/O) so it can be tested with sample emails and tuned from the templates page.

import type { SenderType } from "@/generated/prisma/enums";
import { matches, normalize, stripQuoted } from "@/lib/mail/classify";
import type { Keyword } from "@/lib/mail/default-templates";

export type ScorableTemplate = {
  key: string;
  name: string;
  keywords: Keyword[];
  audience: SenderType[];
  autoDraft: boolean;
};

export type Suggestion = {
  key: string;
  name: string;
  score: number;
  // 0-100: share of the evidence this template got (see PRIOR)
  percent: number;
  matched: string[];
  autoDraft: boolean;
};

// A keyword in the subject counts double: people put the topic there
const SUBJECT_FACTOR = 2;
// Evidence nobody claimed. Keeps one weak hit from showing up as "100%": a single
// weight-3 keyword gives ~33%, a clear email with several strong hits gets 70-90%.
const PRIOR = 6;
// Below this a template is not worth suggesting (one weak keyword in the body)
const MIN_SCORE = 3;
// The best match is drafted automatically only when it is this likely
export const AUTO_DRAFT_PERCENT = 40;

const AUDIENCE_MATCH = 1.3;
const AUDIENCE_MISMATCH = 0.6;

export function suggestTemplates(
  templates: ScorableTemplate[],
  input: { subject: string; text: string; senderType: SenderType | null },
  limit = 3,
): Suggestion[] {
  if (input.senderType === "SPAM" || input.senderType === "POSSIBLE_SPAM") return [];
  const subject = normalize(input.subject.replace(/^\s*((re|fw|fwd|απ|σχετ)\s*:\s*)+/i, ""));
  const body = normalize(stripQuoted(input.text));

  const scored = templates.map((t) => {
    let score = 0;
    const matched: string[] = [];
    for (const { term, weight } of t.keywords) {
      if (matches(subject, term)) score += weight * SUBJECT_FACTOR;
      else if (matches(body, term)) score += weight;
      else continue;
      matched.push(term);
    }
    if (score > 0 && input.senderType && t.audience.length > 0) {
      score *= t.audience.includes(input.senderType) ? AUDIENCE_MATCH : AUDIENCE_MISMATCH;
    }
    return { key: t.key, name: t.name, score: Math.round(score * 10) / 10, matched, autoDraft: t.autoDraft };
  });

  const total = scored.reduce((sum, s) => sum + s.score, 0) + PRIOR;
  return scored
    .filter((s) => s.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => ({ ...s, percent: Math.round((s.score / total) * 100) }));
}

// The suggestion to draft without asking: clearly ahead and meant to be sent as is
export function autoDraftPick(suggestions: Suggestion[]): Suggestion | null {
  const best = suggestions[0];
  return best && best.autoDraft && best.percent >= AUTO_DRAFT_PERCENT ? best : null;
}
