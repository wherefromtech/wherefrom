import { reviewProblem } from "./review";
import type { Claim, Label, ProvenanceResult } from "./types";

const LABELS = new Set<Label>(["sourced", "interpreted", "reasoning", "none"]);

/**
 * Checks that saved JSON is a ProvenanceResult before rendering it, for example a result
 * loaded from a database or a static file. Throws with a clear message when it isn't.
 */
export function parseProvenanceResult(value: unknown): ProvenanceResult {
  const fail = (what: string): never => {
    throw new Error(`Wherefrom: not a valid ProvenanceResult (${what}).`);
  };
  const data = typeof value === "string" ? JSON.parse(value) : value;
  if (typeof data !== "object" || data === null) fail("not an object");
  const r = data as Record<string, unknown>;
  if (typeof r.answer !== "string") fail("answer must be a string");
  if (!Array.isArray(r.claims)) fail("claims must be an array");
  const answer = r.answer as string;
  for (const [i, c] of (r.claims as unknown[]).entries()) {
    const claim = c as Partial<Claim>;
    if (typeof claim !== "object" || claim === null) fail(`claim ${i} is not an object`);
    if (!LABELS.has(claim.label as Label)) fail(`claim ${i} has an unknown label`);
    if (typeof claim.start !== "number" || typeof claim.end !== "number") {
      fail(`claim ${i} needs numeric start and end`);
    }
    if ((claim.start as number) < 0 || (claim.end as number) > answer.length) {
      fail(`claim ${i} offsets fall outside the answer`);
    }
    if (!Array.isArray(claim.evidence)) fail(`claim ${i} needs an evidence array`);
  }
  if (r.reviews !== undefined) {
    if (!Array.isArray(r.reviews)) fail("reviews must be an array");
    for (const [i, review] of (r.reviews as unknown[]).entries()) {
      const problem = reviewProblem(review, data as ProvenanceResult);
      if (problem) fail(`review ${i}: ${problem}`);
    }
  }
  return data as ProvenanceResult;
}

/** Splits the answer into labelled runs and the plain text between them, in order. */
export type ProvenanceRun =
  | { kind: "text"; text: string }
  | { kind: "claim"; text: string; claim: Claim };

export function toRuns(result: ProvenanceResult): ProvenanceRun[] {
  const runs: ProvenanceRun[] = [];
  const claims = [...result.claims].sort((a, b) => a.start - b.start);
  let cursor = 0;
  for (const claim of claims) {
    if (claim.start < cursor) continue; // overlapping claims are skipped rather than duplicated
    if (claim.start > cursor) {
      runs.push({ kind: "text", text: result.answer.slice(cursor, claim.start) });
    }
    runs.push({ kind: "claim", text: result.answer.slice(claim.start, claim.end), claim });
    cursor = claim.end;
  }
  if (cursor < result.answer.length) runs.push({ kind: "text", text: result.answer.slice(cursor) });
  return runs;
}
