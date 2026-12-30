import { Bm25Index, type Bm25Options, type ScoredPassage } from "./bm25";
import { type ChunkOptions, chunkSources } from "./chunk";
import { splitAnswer } from "./split";
import type { ClaimCandidate, Language, Passage, Source } from "./types";

export type CandidateOptions = {
  /** Passages kept per claim. Default 5. */
  topK?: number;
  language?: Language | "auto";
  chunk?: Omit<ChunkOptions, "language">;
  bm25?: Bm25Options;
};

export type ClaimWithCandidates = {
  claim: ClaimCandidate;
  /** Empty for claims that aren't checkable. */
  candidates: ScoredPassage[];
};

/**
 * Steps 2 and 3 of the pipeline: split the answer into claims and find the candidate
 * passages for each checkable claim. Pure and deterministic; no model call.
 */
export function findCandidates(
  answer: string,
  sources: Source[],
  options: CandidateOptions = {},
): ClaimWithCandidates[] {
  return searchCandidates(answer, sources, options).results;
}

/** `findCandidates`, plus the index it searched, so `labelAnswer` can reuse it. */
export function searchCandidates(
  answer: string,
  sources: Source[],
  options: CandidateOptions = {},
): { results: ClaimWithCandidates[]; index: Bm25Index; passages: Passage[] } {
  const language = options.language ?? "auto";
  const passages = chunkSources(sources, { ...options.chunk, language });
  const index = new Bm25Index(passages, options.bm25);
  const topK = options.topK ?? 5;

  const results = splitAnswer(answer, { language }).map((claim) => ({
    claim,
    candidates: claim.checkable ? index.search(claim.text, topK) : [],
  }));
  return { results, index, passages };
}
