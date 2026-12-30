import type { Bm25Options, ScoredPassage } from "./bm25";
import { searchCandidates } from "./candidates";
import type { ChunkOptions } from "./chunk";
import { WherefromError } from "./errors";
import {
  buildJudgeUserPrompt,
  JUDGE_SCHEMA,
  JUDGE_SYSTEM_PROMPT,
  type JudgeClaimInput,
  type JudgePassageInput,
} from "./prompts/judge-v1";
import type {
  Claim,
  Language,
  ModelAdapter,
  Passage,
  ProvenanceResult,
  ProvenanceSummary,
  Source,
} from "./types";
import { parseJudgements, type RawJudgement, validateClaim } from "./validate";
import { VERSION } from "./version";

/**
 * Your own search over the passages, such as embeddings. Gets one sentence and returns the best
 * passages, or their ids, best first.
 */
export type Retrieve = (
  sentence: string,
  context: { passages: Passage[]; topK: number },
) => (Passage | string)[] | Promise<(Passage | string)[]>;

export type LabelOptions = {
  /** Candidate passages per claim. Default 5. */
  topK?: number;
  /**
   * Sources up to this many characters in total are sent to the model whole, so nothing depends
   * on finding the right passage first. Longer ones are searched. Default 12000, about 3000
   * tokens. Set 0 to always search.
   */
  sendWholeUnder?: number;
  /**
   * Replaces the built-in keyword search for longer sources. Useful when answers and sources are
   * in different languages. When it returns nothing for a sentence, keyword search is used.
   */
  retrieve?: Retrieve;
  language?: Language | "auto";
  /** Claims judged per model call. Long answers are split into several calls. Default 40. */
  maxClaimsPerCall?: number;
  /** Extra attempts when the model's reply can't be used. Default 1. */
  retries?: number;
  chunk?: Omit<ChunkOptions, "language">;
  bm25?: Bm25Options;
};

export type LabelInput = {
  answer: string;
  sources: Source[];
  model: ModelAdapter;
  options?: LabelOptions;
};

const DEFAULT_SEND_WHOLE_UNDER = 12_000;
const UNSURE_NOTE =
  "Checked: nothing in the sources shares a word with this sentence, so it was judged against only part of them.";

/** Passages from the start of every source in turn, up to a number of characters. */
function startOfEachSource(passages: Passage[], maxChars: number): ScoredPassage[] {
  const bySource = new Map<string, Passage[]>();
  for (const p of passages) bySource.set(p.sourceId, [...(bySource.get(p.sourceId) ?? []), p]);
  const out: ScoredPassage[] = [];
  let chars = 0;
  for (let round = 0; out.length < passages.length; round++) {
    for (const own of bySource.values()) {
      const passage = own[round];
      if (!passage) continue;
      // At least one passage, however long: the model should never be left with nothing.
      if (out.length > 0 && chars + passage.text.length > maxChars) return out;
      out.push({ passage, score: 0 });
      chars += passage.text.length;
    }
  }
  return out;
}

/**
 * Labels every sentence of `answer` as sourced, interpreted, AI reasoning or none, checked
 * only against `sources`. Usually one model call per answer.
 */
export async function labelAnswer(input: LabelInput): Promise<ProvenanceResult> {
  const { answer, sources, model } = input;
  const options = input.options ?? {};
  if (typeof answer !== "string")
    throw new WherefromError("answer must be a string.", "invalid_input");
  if (!Array.isArray(sources))
    throw new WherefromError("sources must be an array.", "invalid_input");
  if (!model || typeof model.complete !== "function") {
    throw new WherefromError("model must be a model adapter.", "invalid_input");
  }

  const topK = options.topK ?? 5;
  const { results, index, passages } = searchCandidates(answer, sources, {
    topK,
    language: options.language ?? "auto",
    ...(options.chunk ? { chunk: options.chunk } : {}),
    ...(options.bm25 ? { bm25: options.bm25 } : {}),
  });
  const allPassages = new Map(passages.map((p) => [p.id, p]));
  const wholeUnder = options.sendWholeUnder ?? DEFAULT_SEND_WHOLE_UNDER;
  const sendAll = passages.reduce((sum, p) => sum + p.text.length, 0) <= wholeUnder;

  if (options.retrieve && !sendAll) {
    const retrieve = options.retrieve;
    await Promise.all(
      results.map(async (result) => {
        if (!result.claim.checkable) return;
        const found = await retrieve(result.claim.text, { passages, topK });
        const known = found.flatMap((hit) => {
          const passage = allPassages.get(typeof hit === "string" ? hit : hit.id);
          return passage ? [{ passage, score: 0 }] : [];
        });
        if (known.length > 0) result.candidates = known.slice(0, topK);
      }),
    );
  }

  // A sentence like "It employs 150 people." can share no words with its passage ("staff",
  // "the plant"). Such claims borrow the candidates of the sentence before them, and failing
  // that, the passages that best match the whole answer. When not even those share a word, as
  // with a source in another language, the model still gets passages to judge by: all of them,
  // or as many from the start of each source as fit.
  let answerLevel: ScoredPassage[] | undefined;
  let lastResort: ScoredPassage[] | undefined;
  let previous: ScoredPassage[] = [];
  /** Claims judged against only part of the sources, with no sign it was the right part. */
  const unsure = new Set<string>();
  for (const result of results) {
    if (!result.claim.checkable) continue;
    if (result.candidates.length === 0) {
      answerLevel ??= index.search(answer, topK);
      if (previous.length > 0) {
        result.candidates = previous;
      } else if (answerLevel.length > 0) {
        result.candidates = answerLevel;
      } else {
        lastResort ??= startOfEachSource(passages, sendAll ? Number.POSITIVE_INFINITY : wholeUnder);
        result.candidates = lastResort;
      }
    }
    if (result.candidates === lastResort && !sendAll) unsure.add(result.claim.id);
    previous = result.candidates;
  }

  const titles = new Map(sources.map((s) => [s.id, s.title]));

  const toJudge = results.filter((r) => r.claim.checkable && r.candidates.length > 0);
  const judgements = new Map<string, RawJudgement>();
  const batchSize = Math.max(1, options.maxClaimsPerCall ?? 40);

  for (let i = 0; i < toJudge.length; i += batchSize) {
    const batch = toJudge.slice(i, i + batchSize);
    const claims: JudgeClaimInput[] = batch.map((r) => ({
      id: r.claim.id,
      text: r.claim.text,
      passageIds: r.candidates.map((c) => c.passage.id),
    }));
    const passageIds = sendAll
      ? passages.map((p) => p.id)
      : [...new Set(claims.flatMap((c) => c.passageIds))];
    const judged: JudgePassageInput[] = passageIds.map((id) => {
      const passage = allPassages.get(id) as Passage;
      const title = titles.get(passage.sourceId);
      return title ? { id, sourceTitle: title, text: passage.text } : { id, text: passage.text };
    });

    const messages = [
      { role: "system" as const, content: JUDGE_SYSTEM_PROMPT },
      {
        role: "user" as const,
        content: buildJudgeUserPrompt({ answer, claims, passages: judged }),
      },
    ];

    const parsed = await completeWithRetry(model, messages, options.retries ?? 1);
    for (const judgement of parsed) judgements.set(judgement.id, judgement);
  }

  const claims: Claim[] = results.map(({ claim, candidates }) => {
    const base = { id: claim.id, start: claim.start, end: claim.end, text: claim.text };
    if (!claim.checkable) {
      return { ...base, label: "none", evidence: [], confidence: 1 };
    }
    if (candidates.length === 0) {
      return {
        ...base,
        label: "reasoning",
        evidence: [],
        rationale: "There is no source text to check this sentence against.",
        confidence: 0.9,
      };
    }
    const validated = validateClaim({
      claim,
      judgement: judgements.get(claim.id),
      passages: allPassages,
    });
    if (!unsure.has(claim.id) || validated.evidence.length > 0) return validated;
    return {
      ...validated,
      confidence: Math.min(validated.confidence, 0.5),
      rationale: [validated.rationale, UNSURE_NOTE].filter(Boolean).join(" "),
    };
  });

  return {
    answer,
    claims,
    summary: summarize(claims),
    model: model.name,
    version: VERSION,
  };
}

async function completeWithRetry(
  model: ModelAdapter,
  messages: { role: "system" | "user"; content: string }[],
  retries: number,
): Promise<RawJudgement[]> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const output = await model.complete(
        messages,
        JUDGE_SCHEMA as unknown as Record<string, unknown>,
      );
      const parsed = parseJudgements(output);
      if (parsed.length > 0) return parsed;
      lastError = new WherefromError("The model returned no usable labels.", "model_bad_output");
    } catch (error) {
      lastError = error;
      // Request failures (bad key, rate limit) won't fix themselves on an immediate retry.
      if (error instanceof WherefromError && error.code === "model_request_failed") break;
    }
  }
  if (lastError instanceof WherefromError) throw lastError;
  throw new WherefromError("The model call failed.", "model_request_failed", { cause: lastError });
}

/** Counts claims per label. */
export function summarize(claims: Claim[]): ProvenanceSummary {
  const summary: ProvenanceSummary = { sourced: 0, interpreted: 0, reasoning: 0, none: 0 };
  for (const claim of claims) summary[claim.label]++;
  return summary;
}
