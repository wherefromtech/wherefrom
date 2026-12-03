/** A document the answer was built from. Only these sources are ever checked. */
export type Source = {
  id: string;
  title?: string;
  url?: string;
  text: string;
};

/**
 * - `sourced`: a passage states it directly (paraphrase is fine; numbers and dates must match).
 * - `interpreted`: follows from one or more passages but is not stated.
 * - `reasoning`: no passage supports it; model knowledge or invention.
 * - `none`: nothing to check (greetings, transitions, questions).
 */
export type Label = "sourced" | "interpreted" | "reasoning" | "none";

/** Supported languages for splitting and matching. `auto` detects per answer. */
export type Language = "en" | "de";

/** A short span of a source, the unit claims are matched against. */
export type Passage = {
  /** Stable id: `<sourceId>#p<n>`, n counted from 0. */
  id: string;
  sourceId: string;
  /** Character offsets into the source's `text`; `end` is exclusive. */
  start: number;
  end: number;
  text: string;
};

/** The evidence behind a label: a verbatim quote from one passage. */
export type Evidence = {
  sourceId: string;
  passageId: string;
  quote: string;
  /** The rest of the sentence around the quote, so a UI can show the quote in context. */
  context?: { before: string; after: string };
};

/** One sentence of the answer and its label. */
export type Claim = {
  id: string;
  /** Character offsets into the answer; `end` is exclusive. */
  start: number;
  end: number;
  text: string;
  label: Label;
  evidence: Evidence[];
  /** A passage contradicts the claim. */
  conflict?: boolean;
  rationale?: string;
  /** 0..1 */
  confidence: number;
};

export type ProvenanceSummary = Record<Label, number>;

/**
 * An expert's verdict on one labelled sentence.
 *
 * - `confirmed`: the label and its evidence are right.
 * - `rejected`: the label is wrong, and the reviewer doesn't say what it should be.
 * - `corrected`: the label is wrong and `label` holds the right one.
 *
 * A review sits on top of the label and never replaces the record of what the model said:
 * "AI reasoning, confirmed by an expert" is a different statement from "sourced".
 */
export type Review = {
  claimId: string;
  verdict: "confirmed" | "rejected" | "corrected";
  /** The right label, for `corrected` reviews. */
  label?: Label;
  /** Anything the reviewer wants to add: a reason, a better source, a caveat. */
  note?: string;
  reviewer: { id: string; name?: string };
  /** ISO date and time of the review. */
  at: string;
};

/** Plain JSON: store it next to the answer and render it later without another model call. */
export type ProvenanceResult = {
  answer: string;
  claims: Claim[];
  summary: ProvenanceSummary;
  model: string;
  /** Library version that produced the result, so saved results stay interpretable. */
  version: string;
  /** Expert reviews of the labels, added with `addReview`. */
  reviews?: Review[];
};

/** A sentence-sized piece of text with its offsets, as returned by the splitter. */
export type Segment = {
  start: number;
  end: number;
  text: string;
};

/** A segment of the answer, ready to be judged. */
export type ClaimCandidate = Segment & {
  id: string;
  /** False for sentences with nothing to check; they are labelled `none` without a model call. */
  checkable: boolean;
};

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

/** JSON Schema object describing the structured output the judge expects. */
export type JsonSchema = Record<string, unknown>;

/**
 * The only thing Wherefrom needs from a model: one completion that returns JSON
 * matching the given schema. Adapters for OpenAI-compatible APIs, Anthropic and the
 * Vercel AI SDK implement this.
 */
export interface ModelAdapter {
  /** Shown in results, e.g. `openrouter:openai/gpt-4.1-mini`. */
  readonly name: string;
  complete(messages: ChatMessage[], schema: JsonSchema): Promise<unknown>;
}
