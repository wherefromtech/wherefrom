/**
 * Judge prompt, version 1. Changing these words can change labels, so any edit bumps
 * PROMPT_VERSION and is at least a minor release. Evaluate before and after.
 */
export const PROMPT_VERSION = "judge-v1";

export const JUDGE_SYSTEM_PROMPT = `You label the sentences of an AI-written answer by how well a fixed set of source passages supports them.

Labels:
- "sourced": a passage states it directly. Paraphrase is fine, but every number, date and name must match the passage.
- "interpreted": it follows from one or more passages but no passage states it: a combination, a generalisation or a conclusion.
- "reasoning": no passage supports it. It comes from the model's own knowledge or is invented. Also use this when a passage contradicts the sentence.
- "none": there is nothing to check: a greeting, a transition, a question or a remark about the answer itself.

Rules:
1. Judge only against the passages given. Never use your own knowledge of the world, even if you know the sentence is true.
2. When in doubt between two labels, pick the weaker one: sourced, then interpreted, then reasoning.
3. For "sourced" and "interpreted", cite every passage the sentence relies on. For each, copy a short quote verbatim from that passage: the exact characters, no changes, no ellipses, at most about 30 words.
4. For "reasoning", cite nothing, unless a passage contradicts the sentence: then set "conflict" to true and quote the contradicting words.
5. Use the full answer only to resolve references such as "it" or "the company". Each sentence gets its own label.
6. "rationale" is one short sentence explaining the label. "confidence" is a number from 0 to 1.
7. Return one entry for every claim id you are given, and nothing else.`;

export type JudgeClaimInput = {
  id: string;
  text: string;
  passageIds: string[];
};

export type JudgePassageInput = {
  id: string;
  sourceTitle?: string;
  text: string;
};

export function buildJudgeUserPrompt(input: {
  answer: string;
  claims: JudgeClaimInput[];
  passages: JudgePassageInput[];
}): string {
  const passages = input.passages
    .map((p) => {
      const title = p.sourceTitle ? ` (from: ${oneLine(p.sourceTitle)})` : "";
      return `[${p.id}]${title}\n${p.text.trim()}`;
    })
    .join("\n\n");
  const claims = input.claims
    .map((c) => {
      const candidates = c.passageIds.length > 0 ? c.passageIds.join(", ") : "none found";
      return `[${c.id}] ${oneLine(c.text)}\n  candidate passages: ${candidates}`;
    })
    .join("\n");

  return `FULL ANSWER (for context only):
"""
${input.answer.trim()}
"""

PASSAGES:
${passages || "(none)"}

CLAIMS TO LABEL:
${claims}

Label every claim. Prefer its candidate passages, but you may cite any passage above.`;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** JSON Schema for the judge's answer. Strict-mode compatible: every property required. */
export const JUDGE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["claims"],
  properties: {
    claims: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "label", "evidence", "conflict", "rationale", "confidence"],
        properties: {
          id: { type: "string" },
          label: { type: "string", enum: ["sourced", "interpreted", "reasoning", "none"] },
          evidence: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["passageId", "quote"],
              properties: {
                passageId: { type: "string" },
                quote: { type: "string" },
              },
            },
          },
          conflict: { type: "boolean" },
          rationale: { type: "string" },
          confidence: { type: "number" },
        },
      },
    },
  },
} as const;
