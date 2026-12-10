import type { Claim, Evidence, Label, Passage } from "./types";

/** What the judge returned for one claim, before validation. */
export type RawJudgement = {
  id: string;
  label: Label;
  evidence: { passageId: string; quote: string }[];
  conflict: boolean;
  rationale: string;
  confidence: number;
};

const LABELS: readonly Label[] = ["sourced", "interpreted", "reasoning", "none"];

/**
 * Reads the judge's JSON defensively: unknown fields are ignored, wrong types are dropped,
 * and anything unusable becomes an empty list rather than an exception.
 */
export function parseJudgements(output: unknown): RawJudgement[] {
  const root = typeof output === "string" ? safeJson(output) : output;
  const list = isRecord(root) && Array.isArray(root.claims) ? root.claims : [];
  const judgements: RawJudgement[] = [];
  for (const item of list) {
    if (!isRecord(item) || typeof item.id !== "string") continue;
    const label = LABELS.includes(item.label as Label) ? (item.label as Label) : "reasoning";
    const evidence = Array.isArray(item.evidence)
      ? item.evidence
          .filter(isRecord)
          .flatMap((e) =>
            typeof e.passageId === "string" && typeof e.quote === "string"
              ? [{ passageId: e.passageId, quote: e.quote }]
              : [],
          )
      : [];
    judgements.push({
      id: item.id,
      label,
      evidence,
      conflict: item.conflict === true,
      rationale: typeof item.rationale === "string" ? item.rationale : "",
      confidence: typeof item.confidence === "number" ? item.confidence : 0.5,
    });
  }
  return judgements;
}

/** Parses JSON from a model reply, tolerating code fences and text around the object. */
export function safeJson(text: string): unknown {
  const trimmed = text
    // Reasoning models may put their thinking in the reply itself.
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
    .trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const first = trimmed.indexOf("{");
    const last = trimmed.lastIndexOf("}");
    if (first !== -1 && last > first) {
      try {
        return JSON.parse(trimmed.slice(first, last + 1));
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

/**
 * Finds a quote in a passage, tolerating differences in whitespace, quote marks, dashes and
 * letter case. Returns the passage's own characters, or undefined when the quote isn't there.
 */
export function locateQuote(passageText: string, quote: string): string | undefined {
  const range = locateQuoteRange(passageText, quote);
  return range ? passageText.slice(range.start, range.end) : undefined;
}

/** Like `locateQuote`, but returns the quote's character range in the passage. */
export function locateQuoteRange(
  passageText: string,
  quote: string,
): { start: number; end: number } | undefined {
  const needle = canonical(quote).trim();
  if (needle.length < 3) return undefined;

  // Map every canonical character back to its index in the original passage.
  const map: number[] = [];
  let haystack = "";
  let previousSpace = false;
  for (let i = 0; i < passageText.length; i++) {
    const original = passageText.charAt(i);
    // Keep a one-to-one mapping even for characters whose lowercase form is longer.
    const c = canonical(original).charAt(0) || original;
    const isSpace = c === " ";
    if (isSpace && previousSpace) continue;
    haystack += c;
    map.push(i);
    previousSpace = isSpace;
  }

  const at = haystack.indexOf(needle);
  if (at === -1) return undefined;
  return { start: map[at] as number, end: (map[at + needle.length - 1] as number) + 1 };
}

const CONTEXT_LIMIT = 160;

/**
 * The rest of the sentence around a quote: from the previous sentence end to the next one,
 * at most about 160 characters each side, cut at a word with an ellipsis.
 */
export function quoteContext(
  passageText: string,
  range: { start: number; end: number },
): { before: string; after: string } {
  let from = range.start;
  while (from > 0 && !/[.!?]\s/.test(passageText.slice(from - 2, from))) from--;
  let to = range.end;
  while (
    to < passageText.length &&
    !(/[.!?]/.test(passageText.charAt(to - 1)) && /\s/.test(passageText.charAt(to)))
  ) {
    to++;
  }

  let before = passageText.slice(from, range.start).replace(/\s+/g, " ").trimStart();
  let after = passageText.slice(range.end, to).replace(/\s+/g, " ").trimEnd();
  if (before.length > CONTEXT_LIMIT) {
    before = `…${before.slice(before.length - CONTEXT_LIMIT).replace(/^\S*\s/, "")}`;
  }
  if (after.length > CONTEXT_LIMIT) {
    after = `${after.slice(0, CONTEXT_LIMIT).replace(/\s\S*$/, "")}…`;
  }
  return { before, after };
}

function canonical(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’‚′`´]/g, "'")
    .replace(/[“”„″«»]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/\s+/g, " ");
}

const NUMBER = /\d+(?:[.,  ']\d+)*/g;

/**
 * All the values a number token could mean, so "1,000" (English), "1.000" (German) and "1000"
 * match each other, and "3.5" matches "3,5".
 */
export function numberReadings(token: string): Set<string> {
  const readings = new Set<string>();
  const add = (value: number) => {
    if (Number.isFinite(value)) readings.add(String(value));
  };
  // Thin spaces, no-break spaces and apostrophes only ever group thousands.
  const plain = /^\d{1,3}([  ']\d{3})+([.,]\d+)?$/.test(token)
    ? token.replace(/[  ']/g, "")
    : token;

  if (/^\d+$/.test(plain)) add(Number(plain));
  // Dot or comma as decimal mark: "3.5", "3,5".
  if (/^\d+[.,]\d+$/.test(plain)) add(Number(plain.replace(",", ".")));
  // English thousands: "1,000", "12,500.75".
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(plain)) add(Number(plain.replace(/,/g, "")));
  // German thousands: "1.000", "12.500,75".
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(plain)) {
    add(Number(plain.replace(/\./g, "").replace(",", ".")));
  }
  if (readings.size === 0) readings.add(plain);
  return readings;
}

/** Number tokens in a text, each with its possible readings. */
function extractNumbers(text: string): { token: string; readings: Set<string> }[] {
  return [...text.matchAll(NUMBER)].map((m) => ({ token: m[0], readings: numberReadings(m[0]) }));
}

/** Numbers in the claim that none of the passages contain. */
export function missingNumbers(claimText: string, passageTexts: string[]): string[] {
  const available = new Set<string>();
  for (const text of passageTexts) {
    for (const n of extractNumbers(text)) for (const r of n.readings) available.add(r);
  }
  return extractNumbers(claimText)
    .filter((n) => ![...n.readings].some((r) => available.has(r)))
    .map((n) => n.token);
}

type ValidateInput = {
  claim: { id: string; start: number; end: number; text: string };
  judgement: RawJudgement | undefined;
  passages: Map<string, Passage>;
};

/**
 * Turns the judge's raw answer into a trustworthy claim:
 * 1. Evidence pointing at unknown passages, or quotes that don't appear in the passage, is dropped.
 * 2. "sourced" or "interpreted" with no evidence left becomes "reasoning".
 * 3. "sourced" whose numbers or dates don't all appear in its passages becomes "interpreted".
 * 4. A conflict is always shown as "reasoning" with the contradicting quote as evidence.
 */
export function validateClaim({ claim, judgement, passages }: ValidateInput): Claim {
  const base = { id: claim.id, start: claim.start, end: claim.end, text: claim.text };

  if (!judgement) {
    return {
      ...base,
      label: "reasoning",
      evidence: [],
      rationale: "The model returned no judgement for this sentence.",
      confidence: 0,
    };
  }

  const notes = new Set<string>();
  const evidence: Evidence[] = [];
  const seen = new Set<string>();
  for (const item of judgement.evidence) {
    const passage = passages.get(item.passageId);
    const range = passage ? locateQuoteRange(passage.text, item.quote) : undefined;
    if (!passage || !range) {
      notes.add("a quote that isn't in its passage was removed");
      continue;
    }
    const quote = passage.text.slice(range.start, range.end);
    const key = `${passage.id}\u0000${quote}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const context = quoteContext(passage.text, range);
    evidence.push({
      sourceId: passage.sourceId,
      passageId: passage.id,
      quote,
      ...(context.before || context.after ? { context } : {}),
    });
  }

  let label: Label = judgement.label;
  const conflict = judgement.conflict && evidence.length > 0;

  if (conflict) {
    label = "reasoning";
  } else if ((label === "sourced" || label === "interpreted") && evidence.length === 0) {
    label = "reasoning";
    notes.add("no verifiable quote supports it, so it counts as AI reasoning");
  } else if (label === "sourced") {
    const cited = evidence.map((e) => (passages.get(e.passageId) as Passage).text);
    const missing = missingNumbers(claim.text, cited);
    if (missing.length > 0) {
      label = "interpreted";
      const list = missing.map((n) => `"${n}"`).join(", ");
      notes.add(
        `${list} ${missing.length === 1 ? "doesn't" : "don't"} appear in the cited passages`,
      );
    }
  }

  if (label === "none" || (label === "reasoning" && !conflict)) evidence.length = 0;

  const rationale = [
    judgement.rationale.trim(),
    notes.size ? `Checked: ${[...notes].join("; ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const confidence = clamp(
    notes.size > 0 ? Math.min(judgement.confidence, 0.5) : judgement.confidence,
  );

  const result: Claim = { ...base, label, evidence, confidence };
  if (rationale) result.rationale = rationale;
  if (conflict) result.conflict = true;
  return result;
}

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.max(0, Math.min(1, value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
