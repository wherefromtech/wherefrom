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

export type LabelOptions = {
  /** Candidate passages per claim. Default 5. */
  topK?: number;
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
  const { results, index } = searchCandidates(answer, sources, {
    topK,
    language: options.language ?? "auto",
    ...(options.chunk ? { chunk: options.chunk } : {}),
    ...(options.bm25 ? { bm25: options.bm25 } : {}),
  });

  // A sentence like "It employs 150 people." can share no words with its passage ("staff",
  // "the plant"). Such claims borrow the candidates of the sentence before them, and failing
  // that, the passages that best match the whole answer.
  let answerLevel: ScoredPassage[] | undefined;
  let previous: ScoredPassage[] = [];
  for (const result of results) {
    if (!result.claim.checkable) continue;
    if (result.candidates.length === 0) {
      if (previous.length > 0) {
        result.candidates = previous;
      } else {
        answerLevel ??= index.search(answer, topK);
        result.candidates = answerLevel;
      }
    }
    previous = result.candidates;
  }

  const allPassages = new Map<string, Passage>();
  for (const { candidates } of results) {
    for (const { passage } of candidates) allPassages.set(passage.id, passage);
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
    const passageIds = [...new Set(claims.flatMap((c) => c.passageIds))];
    const passages: JudgePassageInput[] = passageIds.map((id) => {
      const passage = allPassages.get(id) as Passage;
      const title = titles.get(passage.sourceId);
      return title ? { id, sourceTitle: title, text: passage.text } : { id, text: passage.text };
    });

    const messages = [
      { role: "system" as const, content: JUDGE_SYSTEM_PROMPT },
      { role: "user" as const, content: buildJudgeUserPrompt({ answer, claims, passages }) },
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
        rationale: "No passage in the sources shares any terms with this sentence.",
        confidence: 0.9,
      };
    }
    return validateClaim({ claim, judgement: judgements.get(claim.id), passages: allPassages });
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
